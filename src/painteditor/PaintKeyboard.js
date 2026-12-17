//////////////////////////////////////////////////
//  Keyboard and screen reader access to the paint editor: the tools, pen sizes,
//  colors and buttons, and the shapes on the canvas. Drawing freehand needs a pointer.
//////////////////////////////////////////////////

import Paint from './Paint';
import PaintAction from './PaintAction';
import PaintUndo from './PaintUndo';
import Path from './Path';
import Ghost from './Ghost';
import Layer from './Layer';
import Transform from './Transform';
import SVGTools from './SVGTools';
import SVG2Canvas from '../utils/SVG2Canvas';
import Camera from './Camera';
import ScratchAudio from '../utils/ScratchAudio';
import {gn} from '../utils/lib';
import {byKeys, text, addStrings, announce, press, fakeEvent, button, name, help, hint,
    isActivate, hasModifier, rowKey, trapTab} from '../editor/ui/EditorKeyboard';

function addPaintStrings () {
    addStrings({
        KEYBOARD_PAINT_EDITOR: 'Paint editor',
        KEYBOARD_PAINT_OPENED: 'Paint editor. The canvas is after the tools; Tab to it to work on shapes.',
        KEYBOARD_PAINT_DONE: 'Done painting',
        KEYBOARD_PAINT_NAME: 'Character name',
        KEYBOARD_TOOL_path: 'Paintbrush',
        KEYBOARD_TOOL_ellipse: 'Circle',
        KEYBOARD_TOOL_rect: 'Rectangle',
        KEYBOARD_TOOL_tri: 'Triangle',
        KEYBOARD_TOOL_select: 'Move',
        KEYBOARD_TOOL_rotate: 'Rotate',
        KEYBOARD_TOOL_stamper: 'Duplicate',
        KEYBOARD_TOOL_scissors: 'Cut',
        KEYBOARD_TOOL_camera: 'Camera',
        KEYBOARD_TOOL_paintbucket: 'Fill',
        KEYBOARD_TOOL_CHOSEN: '{TOOL} tool. {WHAT}',
        KEYBOARD_PEN_SIZES: 'Line width',
        KEYBOARD_PEN_SIZE: 'Line width {N}',
        KEYBOARD_COLORS: 'Colors',
        KEYBOARD_CANVAS: 'Canvas, {COUNT, plural, =0 {no shapes} one {1 shape} other {# shapes}}',
        KEYBOARD_HELP_CANVAS: 'N and P: choose the next or previous shape. Arrow keys: move it, ' +
            'Shift for a little. Enter: use the tool on it, or add the shape the tool draws. ' +
            'R and Shift R: turn it. Delete: cut it. Drawing with the paintbrush needs a mouse or a finger.',
        KEYBOARD_HINT_CANVAS: 'N/P: choose a shape \u00b7 Arrows: move \u00b7 Enter: use the tool \u00b7 ' +
            'R: turn \u00b7 Delete: cut',
        KEYBOARD_SHAPE: '{SHAPE}, {N} of {COUNT}.',
        KEYBOARD_SHAPE_line: 'Line',
        KEYBOARD_SHAPE_shape: 'Shape',
        KEYBOARD_SHAPE_picture: 'Picture',
        KEYBOARD_SHAPE_background: 'Background',
        KEYBOARD_NO_SHAPE: 'No shape is chosen. Press N to choose one.',
        KEYBOARD_NO_SHAPES: 'There are no shapes yet. Choose the circle, rectangle or triangle tool and press Enter.',
        KEYBOARD_CANNOT_CHANGE: 'The background can only be filled.',
        KEYBOARD_ADDED_SHAPE: 'Added a {SHAPE}.',
        KEYBOARD_FILLED: 'Filled with {COLOR}.',
        KEYBOARD_DUPLICATED: 'Duplicated.',
        KEYBOARD_CUT: 'Cut.',
        KEYBOARD_TURNED: 'Turned.',
        KEYBOARD_MOVED_SHAPE: 'Moved.',
        KEYBOARD_NEEDS_POINTER: 'The paintbrush draws with a mouse or a finger. ' +
            'Choose the circle, rectangle or triangle tool to add a shape.',
        KEYBOARD_CAMERA_FLIP: 'Switch camera',
        KEYBOARD_CAMERA_SNAP: 'Take the picture',
        KEYBOARD_CAMERA_CLOSE: 'Close the camera'
    });
}

// What each tool does on the canvas, said when it is chosen
let toolUse = {
    path: 'KEYBOARD_NEEDS_POINTER',
    ellipse: 'Enter adds a circle.',
    rect: 'Enter adds a rectangle.',
    tri: 'Enter adds a triangle.',
    select: 'Arrow keys move the chosen shape.',
    rotate: 'R turns the chosen shape.',
    stamper: 'Enter duplicates the chosen shape.',
    scissors: 'Enter cuts the chosen shape.',
    camera: 'Enter puts a camera picture in the chosen shape.',
    paintbucket: 'Enter fills the chosen shape.'
};

let colorNames = {
    '#FFD2F2': 'Light pink', '#FF99D6': 'Pink', '#FF4583': 'Hot pink', '#C30001': 'Dark red',
    '#FF0023': 'Red', '#FF8300': 'Orange', '#FFB200': 'Gold', '#FFF42E': 'Yellow',
    '#FFF9C2': 'Pale yellow', '#E2FFBD': 'Pale green', '#CFF500': 'Lime green', '#50D823': 'Bright green',
    '#29C130': 'Green', '#2BBF8A': 'Sea green', '#027607': 'Dark green', '#114D24': 'Forest green',
    '#FFFFFF': 'White', '#CCDDE7': 'Light gray', '#61787C': 'Gray', '#1C1C1C': 'Black',
    '#FF64E9': 'Magenta', '#D999FF': 'Lavender', '#A159D3': 'Violet', '#722696': 'Purple',
    '#141463': 'Navy', '#003399': 'Dark blue', '#1D40ED': 'Blue', '#0079D3': 'Medium blue',
    '#009EFF': 'Sky blue', '#76C8FF': 'Light blue', '#ACE0FD': 'Pale blue', '#11B7BC': 'Teal',
    '#21F9F3': 'Turquoise', '#C3FCFC': 'Pale turquoise', '#FDDBB4': 'Peach', '#E4B681': 'Tan',
    '#BF8C5C': 'Light brown', '#955D31': 'Brown', '#6B3D1F': 'Dark brown', '#482D18': 'Darkest brown'
};

let ready = false;
let chosen = null; // the shape the keyboard works on
let recordTimer = undefined;

function colorName (i) {
    return colorNames[Paint.initSwatchList()[i].trim().toUpperCase()];
}

function isOn (el) {
    return el.getAttribute('class').split(' ').pop() == 'on';
}

// A group of choices where the arrow keys move and one is a tab stop
function radios (group, label, items, nameOf, choose) {
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', text(label));
    for (var i = 0; i < items.length; i++) {
        name(items[i], 'radio', nameOf(i));
    }
    group.addEventListener('keydown', function (e) {
        var index = items.indexOf(e.target);
        if (index < 0 || hasModifier(e)) {
            return;
        }
        if (isActivate(e)) {
            e.preventDefault();
            choose(items[index]);
            return;
        }
        var n = rowKey(e, index, items.length);
        if (n < 0) {
            return;
        }
        e.preventDefault();
        choose(items[n]);
        items[n].focus();
    });
}

function canvasShapes () {
    var layer = gn('layer1');
    if (!layer) {
        return [];
    }
    var res = [];
    for (var i = 0; i < layer.childElementCount; i++) {
        var kid = layer.childNodes[i];
        if ((kid.id == 'pathdots') || kid.getAttribute('relatedto')) {
            continue;
        }
        res.push(kid);
    }
    return res;
}

function isFixed (shape) {
    return (shape.getAttribute('fixed') == 'yes') || (shape.getAttribute('stencil') == 'yes');
}

function shapeName (shape) {
    if (isFixed(shape)) {
        return text('KEYBOARD_SHAPE_background');
    }
    if ((shape.tagName == 'image') || (shape.tagName == 'g') || shape.id.indexOf('image') > -1) {
        return text('KEYBOARD_SHAPE_picture');
    }
    if (shape.tagName == 'polyline' || ((shape.getAttribute('fill') == 'none') &&
        !SVG2Canvas.isCloseDPath(shape))) {
        return text('KEYBOARD_SHAPE_line');
    }
    return text('KEYBOARD_SHAPE_shape');
}

export default class PaintKeyboard {
    static setup () {
        addPaintStrings();
        var frame = gn('paintframe');
        frame.setAttribute('role', 'dialog');
        frame.setAttribute('aria-label', text('KEYBOARD_PAINT_EDITOR'));
        frame.addEventListener('keydown', PaintKeyboard.frameKeyDown);

        button(gn('donecheck'), 'KEYBOARD_PAINT_DONE', function (el) {
            Paint.backToProject(fakeEvent(el));
        });
        button(gn('id_pundo'), 'KEYBOARD_UNDO', function (el) {
            PaintUndo.undo(fakeEvent(el));
            PaintKeyboard.afterChange();
        });
        button(gn('id_predo'), 'KEYBOARD_REDO', function (el) {
            PaintUndo.redo(fakeEvent(el));
            PaintKeyboard.afterChange();
        });
        document.forms.spriteform.name.setAttribute('aria-label', text('KEYBOARD_PAINT_NAME'));

        // Tools: the icon has the key, and its class shows whether it is chosen
        var tools = frame.querySelectorAll('.tool[key]');
        for (var i = 0; i < tools.length; i++) {
            var key = tools[i].getAttribute('key');
            button(tools[i], 'KEYBOARD_TOOL_' + key, PaintKeyboard.chooseTool);
        }

        var sizes = Array.prototype.slice.call(gn('sizeSelector').childNodes);
        radios(gn('sizeSelector'), 'KEYBOARD_PEN_SIZES', sizes, function (n) {
            return text('KEYBOARD_PEN_SIZE', {
                N: n + 1
            });
        }, press);

        var swatches = Array.prototype.slice.call(gn('swatches').childNodes);
        radios(gn('swatches'), 'KEYBOARD_COLORS', swatches, colorName, function (el) {
            if (Camera.active) {
                return;
            }
            ScratchAudio.sndFX('splash.wav');
            Paint.setSwatchColor(el);
        });

        var canvas = gn('maincanvas');
        canvas.setAttribute('role', 'application');
        canvas.setAttribute('tabindex', '0');
        canvas.setAttribute('data-kb', '');
        help(canvas, 'KEYBOARD_HELP_CANVAS');
        hint(canvas, gn('workspacebkg').parentNode, 'KEYBOARD_HINT_CANVAS');
        canvas.addEventListener('focus', PaintKeyboard.nameCanvas);
        canvas.addEventListener('blur', function () {
            Ghost.clearLayer();
        });
        canvas.addEventListener('keydown', PaintKeyboard.canvasKeyDown);

        // States follow the classes the paint editor sets
        new MutationObserver(PaintKeyboard.updateStates).observe(frame, {
            attributes: true,
            subtree: true,
            attributeFilter: ['class']
        });
        // The camera's buttons are made when it opens
        new MutationObserver(PaintKeyboard.cameraButtons).observe(gn('backdrop'), {
            childList: true,
            subtree: true
        });
        ready = true;
        PaintKeyboard.updateStates();
    }

    // Paint.layout runs after the project loads, so the setup waits for the first opening
    static opened () {
        if (!ready) {
            PaintKeyboard.setup();
        }
        chosen = null;
        PaintKeyboard.updateStates();
        setTimeout(function () {
            if (!byKeys()) {
                return;
            }
            var tool = gn('paintframe').querySelector('.tool[key][aria-pressed="true"]');
            (tool || gn('donecheck')).focus();
            announce(text('KEYBOARD_PAINT_OPENED'));
        }, 100);
    }

    static updateStates () {
        var frame = gn('paintframe');
        var tools = frame.querySelectorAll('.tool[key]');
        for (var i = 0; i < tools.length; i++) {
            var on = isOn(tools[i]) ? 'true' : 'false';
            if (tools[i].getAttribute('aria-pressed') != on) {
                tools[i].setAttribute('aria-pressed', on);
            }
        }
        var groups = [gn('sizeSelector'), gn('swatches')];
        for (var g = 0; g < groups.length; g++) {
            var items = groups[g].childNodes;
            var any = false;
            for (var j = 0; j < items.length; j++) {
                // a size is on by its own class, a color by its splash
                var el = (g == 0) ? items[j] : items[j].childNodes[1];
                var checked = isOn(el);
                any = any || checked;
                if (items[j].getAttribute('aria-checked') != String(checked)) {
                    items[j].setAttribute('aria-checked', String(checked));
                    items[j].setAttribute('tabindex', checked ? '0' : '-1');
                }
            }
            if (!any && items[0]) {
                items[0].setAttribute('tabindex', '0');
            }
        }
        ['id_pundo', 'id_predo'].forEach(function (id) {
            var off = !isOn(gn(id).childNodes[0]) ? 'true' : 'false';
            if (gn(id).getAttribute('aria-disabled') != off) {
                gn(id).setAttribute('aria-disabled', off);
            }
        });
    }

    static chooseTool (el) {
        var key = el.getAttribute('key');
        Path.quitEditMode();
        if (Camera.active) {
            Camera.doAction(key);
        } else {
            ScratchAudio.sndFX('tap.wav');
            Paint.selectButton(key);
        }
        var use = toolUse[key];
        announce(text('KEYBOARD_TOOL_CHOSEN', {
            TOOL: text('KEYBOARD_TOOL_' + key),
            WHAT: (use.indexOf('KEYBOARD_') == 0) ? text(use) : use
        }));
    }

    static frameKeyDown (e) {
        if (gn('paintframe').className.indexOf('disappear') > -1) {
            return;
        }
        // Undo and redo, except while typing the name
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.target.tagName != 'INPUT')) {
            var key = e.key.toLowerCase();
            var redo = (key == 'y') || ((key == 'z') && e.shiftKey);
            if ((key == 'z') || redo) {
                e.preventDefault();
                var el = gn(redo ? 'id_predo' : 'id_pundo');
                if (el.getAttribute('aria-disabled') != 'true') {
                    PaintUndo[redo ? 'redo' : 'undo'](fakeEvent(el));
                    PaintKeyboard.afterChange();
                    announce(text(redo ? 'KEYBOARD_REDO' : 'KEYBOARD_UNDO'));
                }
                return;
            }
        }
        if (!Camera.active) {
            trapTab(e, gn('paintframe'));
        }
    }

    //////////////////////////////////////////
    // Shapes on the canvas
    //////////////////////////////////////////

    static nameCanvas () {
        PaintKeyboard.labelCanvas();
        if (chosen && (canvasShapes().indexOf(chosen) < 0)) {
            chosen = null;
        }
        PaintKeyboard.showChosen();
    }

    static labelCanvas () {
        var shapes = canvasShapes();
        gn('maincanvas').setAttribute('aria-label', text('KEYBOARD_CANVAS', {
            COUNT: shapes.filter(function (s) {
                return !isFixed(s);
            }).length
        }));
    }

    static showChosen () {
        Ghost.clearLayer();
        if (chosen && chosen.parentNode && (document.activeElement == gn('maincanvas'))) {
            Ghost.highlight([chosen]);
        }
    }

    static describeChosen () {
        var shapes = canvasShapes();
        announce(text('KEYBOARD_SHAPE', {
            SHAPE: shapeName(chosen),
            N: shapes.indexOf(chosen) + 1,
            COUNT: shapes.length
        }));
    }

    // After undo, redo or a change, the chosen shape may be a new element
    static afterChange () {
        Ghost.drawOffscreen();
        var shapes = canvasShapes();
        if (chosen && (shapes.indexOf(chosen) < 0)) {
            chosen = (chosen.id && gn(chosen.id) && (shapes.indexOf(gn(chosen.id)) > -1)) ? gn(chosen.id) : null;
        }
        PaintKeyboard.labelCanvas();
        PaintKeyboard.showChosen();
    }

    static canvasKeyDown (e) {
        if ((e.target != gn('maincanvas')) || e.altKey || e.ctrlKey || e.metaKey || Paint.saving) {
            return;
        }
        var shapes = canvasShapes();
        var key = e.key;
        if ((key == 'n') || (key == 'N') || (key == 'p') || (key == 'P')) {
            e.preventDefault();
            if (shapes.length == 0) {
                announce(text('KEYBOARD_NO_SHAPES'));
                return;
            }
            var back = (key.toLowerCase() == 'p') != e.shiftKey;
            var i = shapes.indexOf(chosen);
            if (i < 0) {
                i = back ? shapes.length - 1 : 0;
            } else {
                i = (i + (back ? shapes.length - 1 : 1)) % shapes.length;
            }
            Path.quitEditMode();
            chosen = shapes[i];
            PaintKeyboard.showChosen();
            PaintKeyboard.describeChosen();
            return;
        }
        var dirs = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1]
        };
        if (dirs[key]) {
            e.preventDefault();
            if (PaintKeyboard.canChange()) {
                var step = e.shiftKey ? 2 : 10;
                PaintKeyboard.move(dirs[key][0] * step, dirs[key][1] * step);
            }
            return;
        }
        if ((key == 'r') || (key == 'R')) {
            e.preventDefault();
            if (PaintKeyboard.canChange()) {
                PaintKeyboard.turn(e.shiftKey ? -15 : 15);
            }
            return;
        }
        if ((key == 'Delete') || (key == 'Backspace')) {
            e.preventDefault();
            if (PaintKeyboard.canChange()) {
                PaintKeyboard.cut();
            }
            return;
        }
        if (isActivate(e)) {
            e.preventDefault();
            PaintKeyboard.useTool();
        }
    }

    static canChange () {
        if (!chosen) {
            announce(text('KEYBOARD_NO_SHAPE'));
            return false;
        }
        if (isFixed(chosen)) {
            ScratchAudio.sndFX('boing.wav');
            announce(text('KEYBOARD_CANNOT_CHANGE'));
            return false;
        }
        return true;
    }

    static useTool () {
        var mode = Paint.mode;
        if ((mode == 'ellipse') || (mode == 'rect') || (mode == 'tri')) {
            PaintKeyboard.addShape(mode);
            return;
        }
        if (mode == 'path') {
            announce(text('KEYBOARD_NEEDS_POINTER'));
            return;
        }
        if (!chosen) {
            announce(text('KEYBOARD_NO_SHAPE'));
            return;
        }
        Path.quitEditMode();
        switch (mode) {
        case 'paintbucket':
            PaintAction.currentShape = chosen;
            PaintAction.paintRegion();
            PaintKeyboard.afterChange();
            announce(text('KEYBOARD_FILLED', {
                COLOR: colorName(PaintKeyboard.colorIndex())
            }));
            break;
        case 'camera':
            Camera.startFeed(chosen);
            break;
        case 'stamper':
            if (PaintKeyboard.canChange()) {
                var before = canvasShapes();
                ScratchAudio.sndFX('copy.wav');
                SVGTools.cloneSVGelement(chosen);
                PaintUndo.record();
                // the copy is the last new shape
                var added = canvasShapes().filter(function (s) {
                    return before.indexOf(s) < 0;
                });
                chosen = added.length ? added[added.length - 1] : chosen;
                PaintKeyboard.afterChange();
                announce(text('KEYBOARD_DUPLICATED'));
            }
            break;
        case 'scissors':
            if (PaintKeyboard.canChange()) {
                PaintKeyboard.cut();
            }
            break;
        default: // move and rotate work with the arrow keys and R
            PaintKeyboard.describeChosen();
            break;
        }
    }

    static colorIndex () {
        var list = gn('swatches').childNodes;
        for (var i = 0; i < list.length; i++) {
            if (isOn(list[i].childNodes[1])) {
                return i;
            }
        }
        return 0;
    }

    // Same shapes as dragging with the circle, rectangle and triangle tools,
    // a quarter of the canvas wide, in the middle
    static addShape (mode) {
        var layer = gn('layer1');
        var w = Number(Paint.root.getAttribute('width'));
        var h = Number(Paint.root.getAttribute('height'));
        var size = Math.round(Math.min(w, h) / 4);
        var x = Math.round((w - size) / 2) + (canvasShapes().length % 5) * 8;
        var y = Math.round((h - size) / 2) + (canvasShapes().length % 5) * 8;
        var shape;
        if (mode == 'rect') {
            shape = Path.makeRectangle(layer, [{x: x, y: y}, {x: x + size, y: y},
                {x: x + size, y: y + size}, {x: x, y: y + size}]);
        } else if (mode == 'ellipse') {
            var el = SVGTools.addEllipse(layer, x + (size / 2), y + (size / 2));
            el.setAttribute('rx', size / 2);
            el.setAttribute('ry', size / 2);
            shape = Path.makeEllipse(el);
            layer.removeChild(el);
        } else {
            shape = SVGTools.addTriangle(layer, x, y);
            var cmds = [['M', x, y + size], ['L', x + size * 0.5, y], ['L', x + size, y + size], ['L', x, y + size]];
            shape.setAttribute('d', SVG2Canvas.arrayToString(cmds) + 'z');
        }
        ScratchAudio.sndFX('snap.wav');
        PaintUndo.record();
        chosen = shape;
        PaintKeyboard.afterChange();
        announce(text('KEYBOARD_ADDED_SHAPE', {
            SHAPE: text('KEYBOARD_TOOL_' + mode).toLowerCase()
        }));
    }

    // Same change as dragging with the move tool: the shape and what sits on it
    static move (dx, dy) {
        Path.quitEditMode();
        var group = Layer.findGroup(chosen);
        window.xform.setTranslate(dx, dy);
        for (var i = 0; i < group.length; i++) {
            Transform.translateTo(group[i], window.xform);
        }
        PaintKeyboard.showChosen();
        // One undo step for a run of key presses
        clearTimeout(recordTimer);
        recordTimer = setTimeout(function () {
            PaintUndo.record();
            Ghost.drawOffscreen();
            announce(text('KEYBOARD_MOVED_SHAPE'));
        }, 400);
    }

    // Same change as the rotate tool (PaintAction.startRotateShape and rotateMouseUp)
    static turn (angle) {
        Path.quitEditMode();
        var group = Layer.findGroup(chosen);
        var g = PaintAction.makeAgroup(group);
        var mtx = Transform.getCombinedMatrices(g);
        var center = SVGTools.getBoxCenter(g);
        center = Transform.point(center.x, center.y, mtx);
        var rot = Transform.getRotation(g);
        rot.setRotate(angle, center.x, center.y);
        for (var i = 0; i < group.length; i++) {
            gn('layer1').appendChild(group[i]);
            Transform.rotateFromPoint(rot, group[i]);
        }
        gn('layer1').removeChild(g);
        PaintUndo.record();
        PaintKeyboard.afterChange();
        announce(text('KEYBOARD_TURNED'));
    }

    static cut () {
        var shapes = canvasShapes();
        var index = shapes.indexOf(chosen);
        Path.quitEditMode();
        PaintAction.currentShape = chosen;
        PaintAction.cutShape();
        PaintAction.currentShape = undefined;
        shapes = canvasShapes();
        chosen = shapes.length ? shapes[Math.min(index, shapes.length - 1)] : null;
        if (chosen && isFixed(chosen)) {
            chosen = null;
        }
        PaintKeyboard.afterChange();
        announce(text('KEYBOARD_CUT'));
    }

    //////////////////////////////////////////
    // Camera
    //////////////////////////////////////////

    static cameraButtons () {
        var close = gn('cameraclose');
        if (!close || close.kbButton) {
            return;
        }
        button(gn('cameraflip'), 'KEYBOARD_CAMERA_FLIP', function () {
            Camera.doAction('cameraflip');
        });
        button(gn('capture'), 'KEYBOARD_CAMERA_SNAP', function () {
            Camera.doAction('camerasnap');
            PaintKeyboard.afterChange();
            gn('maincanvas').focus();
        });
        button(close, 'KEYBOARD_CAMERA_CLOSE', function () {
            Paint.closeCameraMode(fakeEvent(close));
            gn('maincanvas').focus();
        });
        gn('backdrop').addEventListener('keydown', function (e) {
            if (e.key == 'Escape' && gn('cameraclose')) {
                Paint.closeCameraMode(fakeEvent(gn('cameraclose')));
                gn('maincanvas').focus();
            } else if (gn('cameraclose')) {
                trapTab(e, gn('backdrop'));
            }
        });
        if (byKeys()) {
            gn('capture').focus();
        }
    }
}
