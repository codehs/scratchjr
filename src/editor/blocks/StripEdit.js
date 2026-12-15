/*
Edits to a character's scripts in the saved format (see Project.encodeStrip):
a list of strips, each a list of blocks [blocktype, arg, x, y], with the blocks
inside a repeat in a fifth entry.

A path addresses a block as [strip, index, index inside, ...]. A slot is the
path a block would have once inserted, or [strip] for a strip of its own.
kindOf maps a blocktype to 'start', 'end', 'loop' or 'cmd'.

Nothing here touches the page, and nothing changes the scripts it is given.
*/

export function listAt (scripts, path) {
    var list = scripts[path[0]];
    for (var i = 1; i < path.length - 1; i++) {
        list = list[path[i]][4];
    }
    return list;
}

export function blockAt (scripts, path) {
    return listAt(scripts, path)[path[path.length - 1]];
}

export function samePath (a, b) {
    return a.join() == b.join();
}

function copy (scripts) {
    return JSON.parse(JSON.stringify(scripts));
}

function isLoop (block) {
    return block.length > 4;
}

// Strips from top to bottom, then left to right, as they appear in the programming area
export function visualOrder (scripts) {
    var order = [];
    for (var i = 0; i < scripts.length; i++) {
        order.push(i);
    }
    return order.sort(function (a, b) {
        return (scripts[a][0][3] - scripts[b][0][3]) || (scripts[a][0][2] - scripts[b][0][2]) || (a - b);
    });
}

// Takes a block out, with the blocks inside it. A strip left empty goes away;
// a strip that loses its first block stays where it was.
export function removeBlock (scripts, path) {
    var res = copy(scripts);
    var list = listAt(res, path);
    var block = list.splice(path[path.length - 1], 1)[0];
    if (path.length == 2) {
        if (list.length == 0) {
            res.splice(path[0], 1);
        } else if (path[1] == 0) {
            list[0][2] = block[2];
            list[0][3] = block[3];
        }
    }
    return {
        scripts: res,
        block: block
    };
}

// Puts a block in a slot. spot is where a strip of its own starts.
export function insertBlock (scripts, slot, block, spot) {
    var res = copy(scripts);
    block = copy(block);
    if (slot.length == 1) {
        block[2] = spot[0];
        block[3] = spot[1];
        res.splice(slot[0], 0, [block]);
        return res;
    }
    var list = listAt(res, slot);
    if ((slot.length == 2) && (slot[1] == 0) && (list.length > 0)) {
        block[2] = list[0][2];
        block[3] = list[0][3];
    }
    list.splice(slot[slot.length - 1], 0, block);
    return res;
}

// A start block only begins a strip, an end block only finishes one, and
// neither goes inside a repeat (same rules as Scripts.isValid for dragging)
function fits (list, i, top, kind, kindOf) {
    var first = list.length ? kindOf(list[0][0]) : null;
    var last = list.length ? kindOf(list[list.length - 1][0]) : null;
    if (kind == 'start') {
        return top && (i == 0) && (first != 'start');
    }
    if (kind == 'end') {
        return top && (i == list.length) && (last != 'end');
    }
    if ((i == 0) && (first == 'start')) {
        return false;
    }
    return !((i == list.length) && (last == 'end'));
}

function collectSlots (list, prefix, top, kind, kindOf, res) {
    for (var i = 0; i <= list.length; i++) {
        if (fits(list, i, top, kind, kindOf)) {
            res.push(prefix.concat(i));
        }
        if ((i < list.length) && isLoop(list[i])) {
            collectSlots(list[i][4], prefix.concat(i), false, kind, kindOf, res);
        }
    }
}

// Every slot a block of this kind may go in, in the order the slots appear on
// screen, ending with a strip of its own
export function slotsFor (scripts, kind, kindOf, ownStrip) {
    var res = [];
    var order = visualOrder(scripts);
    for (var i = 0; i < order.length; i++) {
        collectSlots(scripts[order[i]], [order[i]], true, kind, kindOf, res);
    }
    res.push(ownStrip);
    return res;
}

// The slot for a new block when the block at path is the current one: right
// after it, or the nearest place its kind allows. Null when the strip has no
// room for it.
export function slotAfter (scripts, path, kind, kindOf) {
    if (!path) {
        return [scripts.length];
    }
    var strip = scripts[path[0]];
    if (kind == 'start') {
        return (kindOf(strip[0][0]) == 'start') ? [scripts.length] : [path[0], 0];
    }
    if (kind == 'end') {
        return (kindOf(strip[strip.length - 1][0]) == 'end') ? null : [path[0], strip.length];
    }
    var block = blockAt(scripts, path);
    if (isLoop(block) && (block[4].length == 0)) {
        return path.concat(0);
    }
    if (kindOf(block[0]) == 'end') {
        return path;
    }
    return path.slice(0, -1).concat(path[path.length - 1] + 1);
}

function lowest (list, bottom) {
    for (var i = 0; i < list.length; i++) {
        bottom = Math.max(bottom, list[i][3] + (isLoop(list[i]) ? 100 : 80));
        if (isLoop(list[i])) {
            bottom = lowest(list[i][4], bottom);
        }
    }
    return bottom;
}

// Where a new strip starts: under the lowest block, in line with the leftmost strip
export function freeSpot (scripts) {
    if (scripts.length == 0) {
        return [30, 30];
    }
    var x = scripts[0][0][2];
    var bottom = 0;
    for (var i = 0; i < scripts.length; i++) {
        x = Math.min(x, scripts[i][0][2]);
        bottom = lowest(scripts[i], bottom);
    }
    return [x, bottom + 20];
}
