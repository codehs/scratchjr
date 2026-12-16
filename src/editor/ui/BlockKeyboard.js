//////////////////////////////////////////////////
//  Keyboard and screen reader access to the blocks: the category
//  selector, the palette and the scripts of the current character
//////////////////////////////////////////////////

import ScratchJr from '../ScratchJr';
import BlockSpecs from '../blocks/BlockSpecs';
import Menu from '../blocks/Menu';
import Palette from './Palette';
import Project from './Project';
import ScriptsPane from './ScriptsPane';
import Undo from './Undo';
import OS from '../../tablet/OS';
import Events from '../../utils/Events';
import Localization from '../../utils/Localization';
import ScratchAudio from '../../utils/ScratchAudio';
import {gn, newHTML, frame, scaleMultiplier} from '../../utils/lib';
import {listAt, blockAt, samePath, visualOrder, removeBlock, insertBlock,
    slotsFor, slotAfter, freeSpot} from '../blocks/StripEdit';

// English text, used when the locale file has no entry for the key
let strings = {
    KEYBOARD_CATEGORIES: 'Block categories',
    KEYBOARD_SCRIPTS: 'Programming area for {NAME}',
    KEYBOARD_SCRIPTS_EMPTY: 'Programming area for {NAME}, no blocks',
    KEYBOARD_BLOCK: 'block',
    KEYBOARD_TEXT_FIELD: 'Words for the block',
    KEYBOARD_PLAY_SOUND: 'Play Sound',
    KEYBOARD_RECORD_SOUND: 'Record a sound',
    KEYBOARD_VALUE: '{BLOCK}, {VALUE}',
    KEYBOARD_POSITION: '{BLOCK}. Block {N} of {COUNT}.',
    KEYBOARD_POSITION_INSIDE: '{BLOCK}. Block {N} of {COUNT} inside {PARENT}.',
    KEYBOARD_SCRIPT_NUMBER: 'Script {N} of {COUNT}.',
    KEYBOARD_COLOR_ORANGE: 'Orange',
    KEYBOARD_COLOR_RED: 'Red',
    KEYBOARD_COLOR_YELLOW: 'Yellow',
    KEYBOARD_COLOR_GREEN: 'Green',
    KEYBOARD_COLOR_BLUE: 'Blue',
    KEYBOARD_COLOR_PURPLE: 'Purple',
    KEYBOARD_SPEED_0: 'Slow',
    KEYBOARD_SPEED_1: 'Medium',
    KEYBOARD_SPEED_2: 'Fast',
    KEYBOARD_WHERE_AFTER: 'after {BLOCK}',
    KEYBOARD_WHERE_BEFORE: 'before {BLOCK}',
    KEYBOARD_WHERE_INSIDE: 'inside {BLOCK}',
    KEYBOARD_WHERE_NEW: 'in a new script',
    KEYBOARD_ADDED: 'Added {BLOCK} {WHERE}.',
    KEYBOARD_PICKED_UP: 'Picked up {BLOCK}. Use the arrow keys to move it, then press Space to drop it.',
    KEYBOARD_MOVED: '{BLOCK} {WHERE}.',
    KEYBOARD_DROPPED: 'Dropped {BLOCK} {WHERE}.',
    KEYBOARD_PUT_BACK: 'Put {BLOCK} back.',
    KEYBOARD_REMOVED: 'Removed {BLOCK}.',
    KEYBOARD_NOTHING_TO_CHANGE: 'This block has nothing to change.',
    KEYBOARD_ALREADY_ENDS: 'This script already has an end block.',
    KEYBOARD_EDIT_NUMBER: 'Type a number, then press Enter.',
    KEYBOARD_RUNNING: 'Running the script.',
    KEYBOARD_STOPPED: 'Stopped.',
    KEYBOARD_UNDO: 'Undo',
    KEYBOARD_REDO: 'Redo',
    KEYBOARD_HINT_CATEGORIES: 'Arrow keys: change the block category',
    KEYBOARD_HINT_PALETTE: 'Arrow keys: choose a block \u00b7 Enter: add it to the script',
    KEYBOARD_HINT_SCRIPT: 'Arrow keys: go to a block \u00b7 Enter: change it \u00b7 Space: pick it up \u00b7 ' +
        'Delete: remove it \u00b7 R: run the script',
    KEYBOARD_HINT_MOVING: 'Arrow keys: move the block \u00b7 Space: drop it \u00b7 Escape: put it back',
    KEYBOARD_HINT_NUMBER: 'Type a number \u00b7 Enter: done \u00b7 Escape: cancel',
    KEYBOARD_HINT_MENU: 'Arrow keys: choose \u00b7 Enter: select \u00b7 Escape: cancel',
    KEYBOARD_HINT_EMPTY: 'No blocks yet. Choose a block in the palette above and press Enter.'
};

// Localization keys of the block names, by blocktype
let names = {
    onflag: 'BLOCKS_GREEN_FLAG',
    onclick: 'BLOCKS_ON_TAP',
    ontouch: 'BLOCKS_ON_TOUCH',
    onmessage: 'BLOCKS_ON_MESSAGE',
    message: 'BLOCKS_SEND_MESSAGE',
    forward: 'BLOCKS_MOVE_RIGHT',
    back: 'BLOCKS_MOVE_LEFT',
    up: 'BLOCKS_MOVE_UP',
    down: 'BLOCKS_MOVE_DOWN',
    right: 'BLOCKS_TURN_RIGHT',
    left: 'BLOCKS_TURN_LEFT',
    hop: 'BLOCKS_HOP',
    home: 'BLOCKS_GO_HOME',
    say: 'BLOCKS_SAY',
    grow: 'BLOCKS_GROW',
    shrink: 'BLOCKS_SHRINK',
    same: 'BLOCKS_RESET_SIZE',
    hide: 'BLOCKS_HIDE',
    show: 'BLOCKS_SHOW',
    changecolor: 'Change color',
    resetcolor: 'Reset color',
    playsnd: 'KEYBOARD_PLAY_SOUND',
    playusersnd: 'BLOCKS_PLAY_RECORDED',
    wait: 'BLOCKS_WAIT',
    stopmine: 'BLOCKS_STOP',
    setspeed: 'BLOCKS_SET_SPEED',
    repeat: 'BLOCKS_REPEAT',
    endstack: 'BLOCKS_END',
    forever: 'BLOCKS_REPEAT_FOREVER',
    gotopage: 'BLOCKS_GO_TO_PAGE'
};

// Localization keys of the category names, in the order of BlockSpecs.categories
let categories = ['BLOCKS_TRIGGERING_BLOCKS', 'BLOCKS_MOTION_BLOCKS', 'BLOCKS_LOOKS_BLOCKS',
    'BLOCKS_SOUND_BLOCKS', 'BLOCKS_CONTROL_BLOCKS', 'BLOCKS_END_BLOCKS'];

let live = undefined; // spoken messages
let hint = undefined; // the keys that work where the focus is
let items = []; // blocks of the current character's scripts, in reading order
let cursor = null; // the block the keyboard was last on; new blocks go after it
let moving = null; // the block being moved, while it is picked up
let activeScript = null;
let textBlock = null; // the block whose words are being typed
let announceTimer = undefined;
let watcher = undefined; // sees the scripts change
let stale = false; // the scripts changed since their blocks were last named
let settleTimer = undefined;
let wasDragged = false; // a drag was under way when the timer last ran

function text (key, formatting) {
    return Localization.localizeWithDefault(key, strings[key] || key, formatting);
}

function nameOf (blocktype) {
    return text(names[blocktype] || blocktype);
}

// Same reading of the specs as Block.setBlockshapeFromSpecs
function kindOf (blocktype) {
    var spec = BlockSpecs.defs[blocktype];
    if (!spec) {
        return 'cmd';
    }
    if (blocktype == 'repeat') {
        return 'loop';
    }
    if (spec[2] == BlockSpecs.yellowStart) {
        return 'start';
    }
    if ((spec[2] == BlockSpecs.redEnd) || (spec[2] == BlockSpecs.redEndLong)) {
        return 'end';
    }
    return 'cmd';
}

function choiceName (arg, choice) {
    if (arg.argType == 'd') {
        return text('KEYBOARD_SPEED_' + BlockSpecs.speeds.indexOf(choice));
    }
    return text('KEYBOARD_COLOR_' + choice.substring(choice.indexOf('_') + 1).toUpperCase());
}

function valueOf (block) {
    var arg = block.arg;
    if (!arg || (arg.argValue == null)) {
        return '';
    }
    switch (arg.argType) {
    case 'm':
        return text('KEYBOARD_COLOR_' + arg.argValue.toString().toUpperCase());
    case 'd':
        return text('KEYBOARD_SPEED_' + arg.argValue);
    case 's':
        return arg.argValue.toString().split('.')[0];
    default:
        return arg.argValue.toString();
    }
}

// What a block is called aloud: its name and the value it shows
function describe (block) {
    var name = nameOf(block.blocktype);
    var value = valueOf(block);
    return (value == '') ? name : text('KEYBOARD_VALUE', {
        BLOCK: name,
        VALUE: value
    });
}

function isKey (e, list) {
    return list.indexOf(e.key) > -1;
}

function hasModifier (e) {
    return e.altKey || e.ctrlKey || e.metaKey;
}

// Where an arrow, Home or End key leads in a row of count things, or -1 for other keys
function rowKey (e, index, count) {
    switch (e.key) {
    case 'ArrowRight':
    case 'ArrowDown':
        return Math.min(index + 1, count - 1);
    case 'ArrowLeft':
    case 'ArrowUp':
        return Math.max(index - 1, 0);
    case 'Home':
        return 0;
    case 'End':
        return count - 1;
    }
    return -1;
}

// True when the focus got there from the keyboard, not from a click or a tap
function byKeyboard (el) {
    try {
        return el.matches(':focus-visible');
    } catch (e) {
        return true; // browsers without :focus-visible
    }
}

// Strips keep their slots together; a strip of its own is a group too
function groupOf (slot) {
    return (slot.length == 1) ? -1 : slot[0];
}

// recreateStrip unescapes the words of say blocks
function escapeWords (list) {
    for (var i = 0; i < list.length; i++) {
        if ((list[i][0] == 'say') && (typeof list[i][1] == 'string')) {
            list[i][1] = escape(list[i][1]);
        }
        if (list[i].length > 4) {
            escapeWords(list[i][4]);
        }
    }
}

export default class BlockKeyboard {
    static setup () {
        live = newHTML('div', 'kbonly', frame);
        live.setAttribute('role', 'status');

        var sel = gn('selectors');
        sel.setAttribute('role', 'tablist');
        sel.setAttribute('aria-label', text('KEYBOARD_CATEGORIES'));
        sel.addEventListener('keydown', BlockKeyboard.categoryKeyDown);

        var pal = gn('palette');
        pal.setAttribute('role', 'toolbar');
        BlockKeyboard.addHelp(pal, 'KEYBOARD_HINT_PALETTE');
        pal.addEventListener('keydown', BlockKeyboard.paletteKeyDown);
        pal.addEventListener('focusin', BlockKeyboard.paletteFocusIn);
        pal.addEventListener('focusout', Palette.closeHelpBalloon);

        var pane = gn('scripts');
        pane.setAttribute('role', 'application');
        BlockKeyboard.addHelp(pane, 'KEYBOARD_HINT_SCRIPT');
        pane.addEventListener('keydown', BlockKeyboard.scriptsKeyDown);
        pane.addEventListener('focusin', BlockKeyboard.scriptsFocusIn);
        hint = newHTML('div', 'kbhint', pane);
        hint.setAttribute('aria-hidden', 'true');

        var field = document.forms.editable.field;
        field.setAttribute('aria-label', text('KEYBOARD_TEXT_FIELD'));
        field.addEventListener('keydown', BlockKeyboard.textKeyDown);
        field.addEventListener('blur', BlockKeyboard.textDone);

        document.addEventListener('focusin', BlockKeyboard.focusMoved);
        document.addEventListener('focusout', function () {
            setTimeout(BlockKeyboard.focusMoved, 0);
        });

        // The palette and the scripts are rebuilt from many places (loading, undo,
        // dragging, switching characters), so watch them instead of each caller
        new MutationObserver(BlockKeyboard.refreshPalette).observe(pal, {
            childList: true
        });
        watcher = new MutationObserver(BlockKeyboard.changed);
        watcher.observe(gn('scriptscontainer'), {
            childList: true,
            subtree: true,
            characterData: true
        });
        // The keys and the focus read the names, so bring them up to date first
        document.addEventListener('keydown', BlockKeyboard.settle, true);
        document.addEventListener('focusin', BlockKeyboard.settle, true);
        BlockKeyboard.refreshPalette();
        BlockKeyboard.refresh();
    }

    // Naming every block takes time a drag with the mouse or a finger should not
    // pay for, so the names wait until the drag is over and are set once
    static changed () {
        if (!live) { // not set up: the page did not turn the keyboard on
            return;
        }
        stale = true;
        if (!settleTimer) {
            settleTimer = setTimeout(BlockKeyboard.settleLater, 100);
        }
    }

    static settleLater () {
        settleTimer = undefined;
        // After a drag, wait once more so the naming does not land on the drop
        if (Events.dragged || wasDragged) {
            wasDragged = Events.dragged;
            settleTimer = setTimeout(BlockKeyboard.settleLater, 100);
        } else {
            BlockKeyboard.settle();
        }
    }

    static settle () {
        if (stale) {
            BlockKeyboard.refresh();
        }
    }

    static addHelp (el, key) {
        var help = newHTML('div', 'kbonly', frame);
        help.setAttribute('id', el.id + 'keys');
        help.textContent = text(key);
        el.setAttribute('aria-describedby', help.id);
    }

    static announce (str) {
        clearTimeout(announceTimer);
        live.textContent = '';
        announceTimer = setTimeout(function () {
            live.textContent = str;
        }, 50);
    }

    static focus (el) {
        // The programming area scrolls with transforms; the browser must not scroll it too
        el.focus({
            preventScroll: true
        });
    }

    static busy () {
        return ScratchJr.onHold || !!Events.dragcanvas;
    }

    //////////////////////////////////////////
    // Names, roles and tab stops
    //////////////////////////////////////////

    static tabs () {
        var res = [];
        var sel = gn('selectors');
        for (var i = 0; i < sel.childElementCount; i++) {
            if (sel.childNodes[i].index != undefined) {
                res.push(sel.childNodes[i]);
            }
        }
        return res;
    }

    static paletteBlocks () {
        var res = [];
        var pal = gn('palette');
        for (var i = 0; i < pal.childElementCount; i++) {
            // Blocks, and the microphone that opens the sound recorder
            if (pal.childNodes[i].owner || (pal.childNodes[i].onmousedown == Palette.recordSound)) {
                res.push(pal.childNodes[i]);
            }
        }
        return res;
    }

    static refreshPalette () {
        var tabs = BlockKeyboard.tabs();
        for (var i = 0; i < tabs.length; i++) {
            var selected = (tabs[i].index == Palette.numcat);
            tabs[i].setAttribute('role', 'tab');
            tabs[i].setAttribute('aria-label', text(categories[tabs[i].index]));
            tabs[i].setAttribute('aria-selected', selected ? 'true' : 'false');
            tabs[i].setAttribute('tabindex', selected ? '0' : '-1');
        }
        gn('palette').setAttribute('aria-label', text(categories[Palette.numcat]));
        var blocks = BlockKeyboard.paletteBlocks();
        var stop = Math.max(blocks.indexOf(document.activeElement), 0);
        for (var j = 0; j < blocks.length; j++) {
            blocks[j].setAttribute('role', 'button');
            if (blocks[j].owner) {
                blocks[j].setAttribute('aria-label', describe(blocks[j].owner));
            } else {
                blocks[j].setAttribute('aria-label', text('KEYBOARD_RECORD_SOUND'));
                blocks[j].setAttribute('data-record', '');
            }
            blocks[j].setAttribute('tabindex', (j == stop) ? '0' : '-1');
        }
    }

    static getActiveScript () {
        if (!ScratchJr.stage || !ScratchJr.stage.currentPage) {
            return null;
        }
        return ScratchJr.getActiveScript();
    }

    // The scripts as saved, strips in the order of Scripts.getEncodableBlocks
    static encode () {
        var sc = BlockKeyboard.getActiveScript();
        sc.owner.removeCaret();
        var tops = sc.owner.getEncodableBlocks();
        var res = [];
        for (var i = 0; i < tops.length; i++) {
            res.push(Project.encodeStrip(tops[i]));
        }
        return res;
    }

    // Reading order follows the screen: a repeat block shows its arrow and its
    // number after the blocks inside it
    static collect (first, prefix, parent, script, scripts) {
        var list = [];
        for (var b = first; b != null; b = b.next) {
            if (!b.isCaret) {
                list.push(b);
            }
        }
        for (var i = 0; i < list.length; i++) {
            var path = prefix.concat(i);
            if (list[i].cShape && list[i].inside) {
                BlockKeyboard.collect(list[i].inside, path, list[i], script, scripts);
            }
            items.push({
                block: list[i],
                path: path,
                n: i + 1,
                count: list.length,
                parent: parent,
                script: script,
                scripts: scripts
            });
        }
    }

    static find (ref) {
        if (!ref) {
            return null;
        }
        var i;
        for (i = 0; i < items.length; i++) {
            if (ref.block && (items[i].block == ref.block)) {
                return items[i];
            }
        }
        for (i = 0; i < items.length; i++) {
            if (ref.path && samePath(items[i].path, ref.path)) {
                return items[i];
            }
        }
        return null;
    }

    static itemFor (div) {
        for (var i = 0; i < items.length; i++) {
            if (items[i].block.div == div) {
                return items[i];
            }
        }
        return null;
    }

    static label (item) {
        var formatting = {
            BLOCK: describe(item.block),
            N: item.n,
            COUNT: item.count
        };
        var key = 'KEYBOARD_POSITION';
        if (item.parent) {
            key = 'KEYBOARD_POSITION_INSIDE';
            formatting.PARENT = nameOf(item.parent.blocktype);
        }
        var str = text(key, formatting);
        if (item.scripts > 1) {
            str += ' ' + text('KEYBOARD_SCRIPT_NUMBER', {
                N: item.script,
                COUNT: item.scripts
            });
        }
        return str;
    }

    static refresh () {
        if (!live) {
            return;
        }
        var sc = BlockKeyboard.getActiveScript();
        if (!sc || (sc.id != activeScript)) {
            cursor = null;
            moving = null;
            activeScript = sc ? sc.id : null;
        }
        items = [];
        if (sc) {
            var tops = sc.owner.getEncodableBlocks();
            var scripts = [];
            for (var k = 0; k < tops.length; k++) {
                scripts.push(Project.encodeStrip(tops[k]));
            }
            var order = visualOrder(scripts);
            for (var n = 0; n < order.length; n++) {
                BlockKeyboard.collect(tops[order[n]], [order[n]], null, n + 1, order.length);
            }
        }
        var current = BlockKeyboard.find(cursor);
        cursor = current ? {
            block: current.block,
            path: current.path
        } : null;
        var held = moving ? BlockKeyboard.find(moving) : null;
        for (var i = 0; i < items.length; i++) {
            var div = items[i].block.div;
            div.setAttribute('role', 'button');
            div.setAttribute('aria-roledescription', text('KEYBOARD_BLOCK'));
            div.setAttribute('aria-label', BlockKeyboard.label(items[i]));
            div.setAttribute('tabindex', (items[i] == (current || items[0])) ? '0' : '-1');
            if (items[i] == held) {
                div.classList.add('kbmoving');
                items[i].block.lift();
            } else if (div.classList.contains('kbmoving')) {
                div.classList.remove('kbmoving');
                items[i].block.drop();
            }
        }
        var pane = gn('scripts');
        var name = sc ? sc.owner.spr.name : '';
        pane.setAttribute('aria-label', text(items.length ? 'KEYBOARD_SCRIPTS' : 'KEYBOARD_SCRIPTS_EMPTY', {
            NAME: name
        }));
        // With no block to land on, the area itself is the tab stop
        if (items.length > 0) {
            pane.removeAttribute('tabindex');
        } else {
            pane.setAttribute('tabindex', '0');
        }
        BlockKeyboard.markAnchor();
        // The names now match the scripts, whatever changes are still to be reported
        watcher.takeRecords();
        stale = false;
    }

    // The block a new block goes after: the one the keyboard was last on, or
    // the end of the first script
    static anchor () {
        var item = BlockKeyboard.find(cursor);
        if (item) {
            return item;
        }
        for (var i = items.length - 1; i > -1; i--) {
            if (items[i].script == 1) {
                return items[i];
            }
        }
        return null;
    }

    // While the palette has the focus, show where its blocks will go
    static markAnchor () {
        var anchor = gn('palette').contains(document.activeElement) ? BlockKeyboard.anchor() : null;
        for (var i = 0; i < items.length; i++) {
            if (items[i] == anchor) {
                items[i].block.div.classList.add('kbanchor');
            } else {
                items[i].block.div.classList.remove('kbanchor');
            }
        }
    }

    static focusMoved () {
        var el = document.activeElement;
        var pane = gn('scripts');
        var key = null;
        if (Menu.openMenu && Menu.openMenu.contains(el)) {
            key = 'KEYBOARD_HINT_MENU';
        } else if (gn('selectors').contains(el)) {
            key = 'KEYBOARD_HINT_CATEGORIES';
        } else if (gn('palette').contains(el)) {
            key = 'KEYBOARD_HINT_PALETTE';
        } else if (el == pane) {
            key = 'KEYBOARD_HINT_EMPTY';
        } else if (pane.contains(el)) {
            key = BlockKeyboard.editingNumber() ? 'KEYBOARD_HINT_NUMBER' :
                (moving ? 'KEYBOARD_HINT_MOVING' : 'KEYBOARD_HINT_SCRIPT');
        }
        if (!byKeyboard(el)) {
            key = null;
        }
        hint.textContent = key ? text(key) : '';
        hint.className = key ? 'kbhint on' : 'kbhint';
        BlockKeyboard.markAnchor();
        // A picked up block is dropped where it is when the keyboard leaves it
        if (moving && !pane.contains(el)) {
            BlockKeyboard.drop(false);
        }
    }

    //////////////////////////////////////////
    // Categories and palette
    //////////////////////////////////////////

    static categoryKeyDown (e) {
        if (BlockKeyboard.busy() || BlockKeyboard.undoKey(e) || hasModifier(e)) {
            return;
        }
        var tabs = BlockKeyboard.tabs();
        var index = tabs.indexOf(e.target);
        var n = rowKey(e, index, tabs.length);
        if ((index < 0) || (n < 0)) {
            return;
        }
        e.preventDefault();
        if (tabs[n].index != Palette.numcat) {
            ScratchAudio.sndFX('keydown.wav');
            Palette.selectCategory(tabs[n].index);
            BlockKeyboard.refreshPalette();
        }
        BlockKeyboard.focus(tabs[n]);
    }

    static paletteKeyDown (e) {
        if (BlockKeyboard.busy() || BlockKeyboard.undoKey(e) || hasModifier(e)) {
            return;
        }
        var blocks = BlockKeyboard.paletteBlocks();
        var index = blocks.indexOf(e.target);
        if (index < 0) {
            return;
        }
        if (isKey(e, ['Enter', ' ', 'Spacebar'])) {
            e.preventDefault();
            if (e.target.owner) {
                BlockKeyboard.addFromPalette(e.target);
            } else {
                Palette.recordSound(e);
            }
            return;
        }
        var n = rowKey(e, index, blocks.length);
        if (n < 0) {
            return;
        }
        e.preventDefault();
        blocks[index].setAttribute('tabindex', '-1');
        blocks[n].setAttribute('tabindex', '0');
        BlockKeyboard.focus(blocks[n]);
    }

    // Same name balloon a tap on the block shows
    static paletteFocusIn (e) {
        if (e.target.owner && ScratchJr.getSprite()) {
            Palette.closeHelpBalloon();
            Palette.showHelp(e, e.target);
        }
    }

    static addFromPalette (div) {
        if (!BlockKeyboard.getActiveScript() || !ScratchJr.getSprite()) {
            return;
        }
        ScratchJr.unfocus();
        BlockKeyboard.refresh();
        var block = div.owner;
        var kind = kindOf(block.blocktype);
        var arg = block.getArgValue();
        if (!arg && (arg != 0)) {
            arg = 'null';
        }
        var data = [block.blocktype, arg, 0, 0];
        if (kind == 'loop') {
            data.push([]);
        }
        var scripts = BlockKeyboard.encode();
        var anchor = BlockKeyboard.anchor();
        var slot = slotAfter(scripts, anchor ? anchor.path : null, kind, kindOf);
        if (!slot) {
            ScratchAudio.sndFX('boing.wav');
            BlockKeyboard.announce(text('KEYBOARD_ALREADY_ENDS'));
            return;
        }
        BlockKeyboard.rebuild(insertBlock(scripts, slot, data, freeSpot(scripts)));
        cursor = {
            path: (slot.length == 1) ? [slot[0], 0] : slot
        };
        BlockKeyboard.record('add');
        BlockKeyboard.refresh();
        OS.analyticsEvent('editor', 'new_block_' + block.blocktype);
        ScratchAudio.sndFX('snap.wav');
        var added = BlockKeyboard.find(cursor);
        if (added) {
            BlockKeyboard.reveal(added.block.div);
        }
        BlockKeyboard.announce(text('KEYBOARD_ADDED', {
            BLOCK: describe(block),
            WHERE: BlockKeyboard.where(scripts, slot)
        }));
    }

    //////////////////////////////////////////
    // Changing the scripts
    //////////////////////////////////////////

    // Same rebuild as Undo.redoScripts
    static rebuild (scripts) {
        var sc = BlockKeyboard.getActiveScript();
        if (!ScratchJr.runtime.inactive()) {
            ScratchJr.stopStrips();
        }
        while (sc.childElementCount > 0) {
            sc.removeChild(sc.childNodes[0]);
        }
        sc.owner.flowCaret = null;
        var list = JSON.parse(JSON.stringify(scripts));
        escapeWords(list);
        for (var i = 0; i < list.length; i++) {
            BlockKeyboard.pin(sc.owner, sc.owner.recreateStrip(list[i])[0], scripts[i][0]);
        }
        ScriptsPane.scroll.adjustCanvas();
        ScriptsPane.scroll.refresh();
        BlockKeyboard.refresh();
    }

    // recreateStrip moves a repeat up from its saved place when it holds a
    // taller block, such as another repeat. Put the script back, or it would
    // creep up the page with every keyboard edit.
    static pin (owner, first, data) {
        if (!first || (first.blocktype != data[0])) {
            return;
        }
        var dx = data[2] * first.scale - first.div.left;
        var dy = data[3] * first.scale - first.div.top;
        if ((Math.abs(dx) < 0.01) && (Math.abs(dy) < 0.01)) {
            return;
        }
        var group = owner.findGroup(first);
        for (var i = 0; i < group.length; i++) {
            group[i].moveBlock(group[i].div.left + dx, group[i].div.top + dy);
        }
    }

    static record (name) {
        var spr = BlockKeyboard.getActiveScript().owner.spr;
        Undo.record({
            action: 'scripts',
            where: spr.div.parentNode.owner.id,
            who: spr.id
        });
        ScratchJr.storyStart('BlockKeyboard.' + name);
    }

    // Names a slot in scripts that do not hold the block yet
    static where (scripts, slot) {
        if (slot.length == 1) {
            return text('KEYBOARD_WHERE_NEW');
        }
        var list = listAt(scripts, slot);
        var i = slot[slot.length - 1];
        if (i > 0) {
            return text('KEYBOARD_WHERE_AFTER', {
                BLOCK: nameOf(list[i - 1][0])
            });
        }
        if (slot.length > 2) {
            return text('KEYBOARD_WHERE_INSIDE', {
                BLOCK: nameOf(blockAt(scripts, slot.slice(0, -1))[0])
            });
        }
        return text('KEYBOARD_WHERE_BEFORE', {
            BLOCK: nameOf(list[0][0])
        });
    }

    // Scrolls the programming area when a block is cut off by its edges
    static reveal (div) {
        var sc = BlockKeyboard.getActiveScript();
        var pane = gn('scriptscontainer');
        var at = new WebKitCSSMatrix(window.getComputedStyle(sc).webkitTransform);
        var margin = 24 * scaleMultiplier;
        var left = div.left + at.m41;
        var top = div.top + at.m42;
        var right = pane.offsetWidth - left - div.offsetWidth;
        var bottom = pane.offsetHeight - top - div.offsetHeight - margin; // the key hint sits there
        var dx = (left < 0) ? margin - left : ((right < 0) ? right - margin : 0);
        var dy = (top < 0) ? margin - top : ((bottom < 0) ? bottom - margin : 0);
        if ((dx != 0) || (dy != 0)) {
            Events.move3D(sc, dx, dy);
            ScriptsPane.scroll.refresh();
        }
    }

    static focusPath (path) {
        var item = BlockKeyboard.find({
            path: path
        });
        if (item) {
            BlockKeyboard.focus(item.block.div);
        }
        return item;
    }

    // After a block is gone: the block that took its place, the one before it,
    // the repeat it was in, any block, or the empty area
    static focusNear (path) {
        var last = path[path.length - 1];
        var tries = [path];
        if (last > 0) {
            tries.push(path.slice(0, -1).concat(last - 1));
        }
        if (path.length > 2) {
            tries.push(path.slice(0, -1));
        }
        for (var i = 0; i < tries.length; i++) {
            if (BlockKeyboard.focusPath(tries[i])) {
                return;
            }
        }
        BlockKeyboard.focus(items.length ? items[0].block.div : gn('scripts'));
    }

    //////////////////////////////////////////
    // Scripts
    //////////////////////////////////////////

    static scriptsFocusIn (e) {
        // Focus from the Tab key scrolls the area; it scrolls with transforms only
        gn('scripts').scrollLeft = 0;
        gn('scripts').scrollTop = 0;
        var item = BlockKeyboard.itemFor(e.target);
        if (!item) {
            return;
        }
        for (var i = 0; i < items.length; i++) {
            items[i].block.div.setAttribute('tabindex', (items[i] == item) ? '0' : '-1');
        }
        cursor = {
            block: item.block,
            path: item.path
        };
        if (byKeyboard(e.target)) {
            BlockKeyboard.reveal(item.block.div);
        }
    }

    static editingNumber () {
        var arg = ScratchJr.activeFocus;
        return !!arg && (arg.type == 'blockarg') && !arg.isText();
    }

    static scriptsKeyDown (e) {
        if (BlockKeyboard.busy()) {
            return;
        }
        if (BlockKeyboard.editingNumber()) {
            BlockKeyboard.numberKeyDown(e);
            return;
        }
        BlockKeyboard.refresh();
        var item = BlockKeyboard.itemFor(e.target);
        if (moving) {
            if (item) {
                BlockKeyboard.movingKeyDown(e);
            }
            return;
        }
        if (BlockKeyboard.undoKey(e) || !item || hasModifier(e)) {
            return;
        }
        var target = BlockKeyboard.neighbor(item, e.key);
        if (target) {
            e.preventDefault();
            BlockKeyboard.focus(target.block.div);
            return;
        }
        switch (e.key) {
        case 'Enter':
            e.preventDefault();
            BlockKeyboard.edit(item, e);
            break;
        case ' ':
        case 'Spacebar':
            e.preventDefault();
            BlockKeyboard.pickUp(item);
            break;
        case 'Delete':
        case 'Backspace':
            e.preventDefault();
            BlockKeyboard.remove(item);
            break;
        case 'r':
        case 'R':
            ScriptsPane.runBlock(e, item.block.div);
            BlockKeyboard.announce(text('KEYBOARD_RUNNING'));
            break;
        case 'Escape':
            if (!ScratchJr.runtime.inactive()) {
                ScratchJr.stopStripsFromTop(e);
                BlockKeyboard.announce(text('KEYBOARD_STOPPED'));
            }
            break;
        default:
            // Typing a number on a block with a number starts changing it
            if (/^[0-9-]$/.test(e.key) && item.block.arg && (item.block.arg.argType == 'n')) {
                BlockKeyboard.edit(item, e);
                ScratchJr.handleKeyDown(e);
                BlockKeyboard.announce(item.block.arg.input.textContent);
            }
            break;
        }
    }

    // The block an arrow, Home or End key leads to. Left and right stay in the
    // script, up and down go to the script above or below.
    static neighbor (item, key) {
        var index = items.indexOf(item);
        var i;
        switch (key) {
        case 'ArrowRight':
            return (items[index + 1] && (items[index + 1].script == item.script)) ? items[index + 1] : item;
        case 'ArrowLeft':
            return (items[index - 1] && (items[index - 1].script == item.script)) ? items[index - 1] : item;
        case 'ArrowDown':
        case 'ArrowUp':
        case 'Home':
            var script = item.script + ((key == 'ArrowDown') ? 1 : ((key == 'ArrowUp') ? -1 : 0));
            for (i = 0; i < items.length; i++) {
                if (items[i].script == script) {
                    return items[i];
                }
            }
            return item;
        case 'End':
            for (i = items.length - 1; i > -1; i--) {
                if (items[i].script == item.script) {
                    return items[i];
                }
            }
        }
        return null;
    }

    static remove (item) {
        var scripts = BlockKeyboard.encode();
        var name = describe(item.block);
        BlockKeyboard.rebuild(removeBlock(scripts, item.path).scripts);
        BlockKeyboard.record('remove');
        ScratchAudio.sndFX('cut.wav');
        BlockKeyboard.focusNear(item.path);
        BlockKeyboard.announce(text('KEYBOARD_REMOVED', {
            BLOCK: name
        }));
    }

    //////////////////////////////////////////
    // Changing what a block shows
    //////////////////////////////////////////

    static edit (item, e) {
        var arg = item.block.arg;
        var type = arg ? arg.argType : null;
        if ((type == 'm') || (type == 'd')) {
            BlockKeyboard.openMenu(item.block, e);
            return;
        }
        if (((type != 'n') && (type != 't')) || !arg.input) {
            ScratchAudio.sndFX('boing.wav');
            BlockKeyboard.announce(text('KEYBOARD_NOTHING_TO_CHANGE'));
            return;
        }
        ScratchJr.clearSelection();
        ScratchJr.blur();
        if (type == 't') {
            textBlock = item.block;
        }
        ScratchJr.editArg(e, arg.input);
        if (type == 'n') {
            BlockKeyboard.announce(text('KEYBOARD_EDIT_NUMBER'));
            BlockKeyboard.focusMoved();
        }
    }

    // While the number pad is open, ScratchJr.handleKeyDown takes the digits
    static numberKeyDown (e) {
        var arg = ScratchJr.activeFocus;
        if (isKey(e, ['Enter', 'Escape', 'Tab'])) {
            if (e.key == 'Escape') {
                arg.setValue(arg.oldvalue);
            }
            if (e.key != 'Tab') {
                e.preventDefault();
            }
            ScratchJr.editDone();
            BlockKeyboard.refresh();
            BlockKeyboard.announce(describe(arg.daddy));
            BlockKeyboard.focusMoved();
            return;
        }
        if (isKey(e, ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar'])) {
            e.preventDefault();
            return;
        }
        setTimeout(function () {
            if (ScratchJr.activeFocus == arg) {
                BlockKeyboard.announce(arg.input.textContent);
            }
        }, 0);
    }

    static textKeyDown (e) {
        if ((e.key == 'Escape') && ScratchJr.activeFocus) {
            e.target.value = ScratchJr.activeFocus.oldvalue;
            e.target.blur();
        }
    }

    // The words were typed in the text field; go back to their block
    static textDone () {
        var block = textBlock;
        textBlock = null;
        if (!block) {
            return;
        }
        setTimeout(function () {
            BlockKeyboard.refresh();
            if (BlockKeyboard.itemFor(block.div)) {
                BlockKeyboard.focus(block.div);
                BlockKeyboard.announce(describe(block));
            }
        }, 0);
    }

    static openMenu (block, e) {
        var arg = block.arg;
        arg.pressDropDown(e, arg.closeMenu);
        var mu = Menu.openMenu;
        if (!mu) {
            return;
        }
        var list = JSON.parse(arg.list);
        var current = 0;
        mu.setAttribute('role', 'menu');
        mu.setAttribute('aria-label', nameOf(block.blocktype));
        for (var i = 0; i < list.length; i++) {
            var name = choiceName(arg, list[i]);
            var choice = mu.childNodes[i];
            choice.setAttribute('role', 'menuitemradio');
            choice.setAttribute('aria-label', name);
            choice.setAttribute('aria-checked', (name == valueOf(block)) ? 'true' : 'false');
            choice.setAttribute('tabindex', '-1');
            if (name == valueOf(block)) {
                current = i;
            }
        }
        mu.addEventListener('keydown', function (evt) {
            BlockKeyboard.menuKeyDown(evt, block);
        });
        BlockKeyboard.focus(mu.childNodes[current]);
    }

    static menuKeyDown (e, block) {
        var mu = Menu.openMenu;
        if (!mu) {
            return;
        }
        var count = mu.childElementCount;
        var index = Array.prototype.indexOf.call(mu.childNodes, document.activeElement);
        var n = index;
        e.stopPropagation();
        switch (e.key) {
        case 'Enter':
        case ' ':
        case 'Spacebar':
            if (index < 0) {
                return;
            }
            mu.childNodes[index].onmousedown(e);
            break;
        case 'Escape':
        case 'Tab':
            Menu.closeMyOpenMenu();
            break;
        case 'ArrowRight':
            n = index + 1;
            break;
        case 'ArrowLeft':
            n = index - 1;
            break;
        case 'ArrowDown':
            n = index + block.arg.numperrow;
            break;
        case 'ArrowUp':
            n = index - block.arg.numperrow;
            break;
        case 'Home':
            n = 0;
            break;
        case 'End':
            n = count - 1;
            break;
        default:
            return;
        }
        e.preventDefault();
        if (Menu.openMenu) {
            if ((n > -1) && (n < count)) {
                BlockKeyboard.focus(mu.childNodes[n]);
            }
            return;
        }
        BlockKeyboard.refresh();
        BlockKeyboard.focus(block.div);
        BlockKeyboard.announce(describe(block));
    }

    //////////////////////////////////////////
    // Moving a block
    //////////////////////////////////////////

    static pickUp (item) {
        var scripts = BlockKeyboard.encode();
        var removed = removeBlock(scripts, item.path);
        var alone = removed.scripts.length < scripts.length;
        var home = alone ? [item.path[0]] : item.path;
        var slots = slotsFor(removed.scripts, kindOf(item.block.blocktype), kindOf,
            alone ? home : [removed.scripts.length]);
        var index = -1;
        for (var i = 0; i < slots.length; i++) {
            if (samePath(slots[i], home)) {
                index = i;
            }
        }
        if (index < 0) {
            ScratchAudio.sndFX('boing.wav');
            return;
        }
        moving = {
            block: item.block, // until the first move rebuilds the scripts
            path: item.path,
            origin: item.path,
            original: scripts,
            base: removed.scripts,
            data: removed.block,
            slots: slots,
            index: index,
            start: index,
            spot: alone ? [removed.block[2], removed.block[3]] : freeSpot(removed.scripts)
        };
        ScratchAudio.sndFX('grab.wav');
        BlockKeyboard.refresh();
        BlockKeyboard.focusMoved();
        BlockKeyboard.announce(text('KEYBOARD_PICKED_UP', {
            BLOCK: describe(item.block)
        }));
    }

    static movingKeyDown (e) {
        var slots = moving.slots;
        var index = moving.index;
        var group = groupOf(slots[index]);
        var n = index;
        switch (e.key) {
        case ' ':
        case 'Spacebar':
        case 'Enter':
            e.preventDefault();
            BlockKeyboard.drop(true);
            return;
        case 'Escape':
            e.preventDefault();
            BlockKeyboard.putBack();
            return;
        case 'ArrowRight':
            n = index + 1;
            break;
        case 'ArrowLeft':
            n = index - 1;
            break;
        case 'ArrowDown':
            while ((n < slots.length) && (groupOf(slots[n]) == group)) {
                n++;
            }
            break;
        case 'ArrowUp':
            while ((n > -1) && (groupOf(slots[n]) == group)) {
                n--;
            }
            while ((n > 0) && (groupOf(slots[n - 1]) == groupOf(slots[n]))) {
                n--;
            }
            break;
        default:
            return;
        }
        e.preventDefault();
        if ((n < 0) || (n >= slots.length)) {
            ScratchAudio.sndFX('boing.wav');
            return;
        }
        BlockKeyboard.moveTo(n);
    }

    static moveTo (index) {
        var slot = moving.slots[index];
        moving.index = index;
        moving.block = null;
        moving.path = (slot.length == 1) ? [slot[0], 0] : slot;
        BlockKeyboard.rebuild(insertBlock(moving.base, slot, moving.data, moving.spot));
        BlockKeyboard.focusPath(moving.path);
        BlockKeyboard.announce(text('KEYBOARD_MOVED', {
            BLOCK: nameOf(moving.data[0]),
            WHERE: BlockKeyboard.where(moving.base, slot)
        }));
    }

    static drop (stay) {
        var move = moving;
        moving = null;
        if (move.index != move.start) {
            BlockKeyboard.record('move');
            ScratchAudio.sndFX('snap.wav');
        }
        BlockKeyboard.refresh();
        BlockKeyboard.announce(text('KEYBOARD_DROPPED', {
            BLOCK: nameOf(move.data[0]),
            WHERE: BlockKeyboard.where(move.base, move.slots[move.index])
        }));
        if (stay) {
            BlockKeyboard.focusMoved();
        }
    }

    static putBack () {
        var move = moving;
        moving = null;
        if (!move.block) {
            BlockKeyboard.rebuild(move.original);
        }
        BlockKeyboard.refresh();
        BlockKeyboard.focusPath(move.origin);
        BlockKeyboard.focusMoved();
        BlockKeyboard.announce(text('KEYBOARD_PUT_BACK', {
            BLOCK: nameOf(move.data[0])
        }));
    }

    //////////////////////////////////////////
    // Undo and redo
    //////////////////////////////////////////

    // Ctrl or Cmd with Z undoes; with Shift and Z, or with Y, redoes
    static undoKey (e) {
        var key = e.key.toLowerCase();
        if (!(e.ctrlKey || e.metaKey) || e.altKey || ((key != 'z') && (key != 'y'))) {
            return false;
        }
        var redo = (key == 'y') || e.shiftKey;
        var inScripts = gn('scripts').contains(document.activeElement);
        var inPalette = BlockKeyboard.paletteBlocks().indexOf(document.activeElement);
        var path = cursor ? cursor.path : [0, 0];
        if (redo) {
            Undo.nextStep(e);
        } else {
            Undo.prevStep(e);
        }
        BlockKeyboard.refresh();
        if (inScripts) {
            BlockKeyboard.focusNear(path);
        }
        // Undo rebuilds the sound and end palettes, which drops the focus
        var blocks = BlockKeyboard.paletteBlocks();
        if ((inPalette > -1) && (blocks.indexOf(document.activeElement) < 0) && (blocks.length > 0)) {
            BlockKeyboard.refreshPalette(); // the new blocks cannot take the focus before this
            BlockKeyboard.focus(blocks[Math.min(inPalette, blocks.length - 1)]);
            BlockKeyboard.refreshPalette(); // moves the tab stop to the focused block
        }
        BlockKeyboard.announce(text(redo ? 'KEYBOARD_REDO' : 'KEYBOARD_UNDO'));
        return true;
    }
}
