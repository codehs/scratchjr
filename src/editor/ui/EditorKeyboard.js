//////////////////////////////////////////////////
//  Keyboard and screen reader access to the rest of the editor: the top bar,
//  the character and page lists, the stage, the library and the sound recorder.
//  BlockKeyboard covers the blocks and PaintKeyboard the paint editor.
//////////////////////////////////////////////////

import ScratchJr from '../ScratchJr';
import Grid from './Grid';
import Library from './Library';
import Palette from './Palette';
import Thumbs from './Thumbs';
import UI from './UI';
import Undo from './Undo';
import PaintKeyboard from '../../painteditor/PaintKeyboard';
import Localization from '../../utils/Localization';
import ScratchAudio from '../../utils/ScratchAudio';
import {gn, newHTML} from '../../utils/lib';

// English text, used when the locale file has no entry for the key
let strings = {
    KEYBOARD_HOME: 'Home',
    KEYBOARD_FULL_SCREEN: 'Full screen',
    KEYBOARD_LEAVE_FULL_SCREEN: 'Leave full screen',
    KEYBOARD_FULL_SCREEN_ON: 'Full screen. Press Escape to leave.',
    KEYBOARD_GRID: 'Grid',
    KEYBOARD_CHANGE_BACKGROUND: 'Choose a background',
    KEYBOARD_ADD_TEXT: 'Add words to the stage',
    KEYBOARD_RESET: 'Reset characters',
    KEYBOARD_GREEN_FLAG: 'Green flag',
    KEYBOARD_STOP: 'Stop',
    KEYBOARD_STARTED: 'Started the green flag scripts.',
    KEYBOARD_STOPPED: 'Stopped.',
    KEYBOARD_SAVE: 'Save',
    KEYBOARD_PROJECT_INFO: 'Project information',
    KEYBOARD_DONE: 'Done',
    KEYBOARD_UNDO: 'Undo',
    KEYBOARD_REDO: 'Redo',
    KEYBOARD_NEXT_PAGE: 'Next page',
    KEYBOARD_PREVIOUS_PAGE: 'Previous page',
    KEYBOARD_CHARACTERS: 'Characters',
    KEYBOARD_ADD_CHARACTER: 'Add a character',
    KEYBOARD_HELP_CHARACTERS: 'Arrow keys: choose a character. Enter: paint it. Delete: remove it.',
    KEYBOARD_REMOVED_CHARACTER: 'Removed {NAME}.',
    KEYBOARD_PAGES: 'Pages',
    KEYBOARD_PAGE: 'Page {N}',
    KEYBOARD_ADD_PAGE: 'Add a page',
    KEYBOARD_HELP_PAGES: 'Arrow keys: choose a page. Enter: go to it. ' +
        'Alt with the up or down arrow: move it. Delete: remove it.',
    KEYBOARD_ON_PAGE: 'Page {N} of {COUNT}.',
    KEYBOARD_PAGE_MOVED: 'Moved to page {N}.',
    KEYBOARD_PAGE_REMOVED: 'Removed page {N}.',
    KEYBOARD_STAGE: 'Stage, page {N}. {NAME} is selected.',
    KEYBOARD_STAGE_EMPTY: 'Stage, page {N}. No character is selected.',
    KEYBOARD_HELP_STAGE: 'Arrow keys: move the selected character one square. ' +
        'Shift with arrow keys: move it a little. Enter: tap it.',
    KEYBOARD_HINT_STAGE: 'Arrow keys: move the character \u00b7 Shift+arrows: a little \u00b7 Enter: tap it',
    KEYBOARD_STAGE_POSITION: '{NAME}, column {X}, row {Y}.',
    KEYBOARD_NO_CHARACTER: 'No character is selected.',
    KEYBOARD_LIBRARY_CHARACTERS: 'Choose a character',
    KEYBOARD_LIBRARY_BACKGROUNDS: 'Choose a background',
    KEYBOARD_HELP_LIBRARY: 'Arrow keys: look through them. Enter: choose one. Enter again: add it. ' +
        'Escape: cancel.',
    KEYBOARD_LIBRARY_ITEM: 'Choice {N}',
    KEYBOARD_PAINT_NEW: 'Paint',
    KEYBOARD_OK: 'OK',
    KEYBOARD_CANCEL: 'Cancel',
    KEYBOARD_RECORDER: 'Sound recorder',
    KEYBOARD_RECORD_SOUND: 'Record a sound',
    KEYBOARD_RECORD: 'Record',
    KEYBOARD_STOP_SOUND: 'Stop',
    KEYBOARD_PLAY: 'Play',
    KEYBOARD_SAVE_SOUND: 'Save the sound',
    KEYBOARD_RECORDING: 'Recording.',
    KEYBOARD_RECORDING_STOPPED: 'Recording stopped. Press Play to hear it, or Save the sound.',
    KEYBOARD_PLAYING: 'Playing.',
    KEYBOARD_PLAYING_DONE: 'Done playing.',
    KEYBOARD_RECORDER_CLOSED: 'Closed the sound recorder.'
};

let live = undefined; // spoken messages, outside the editor frame so they work over the library and the paint editor
let announceTimer = undefined;
let region = null; // the list the keyboard was last in, to put the focus back after it is rebuilt
let pageFocus = null; // the page thumbnail the keyboard was last on
let moveTimer = undefined;
let returnTo = null; // what gets the focus back when the library or the recorder closes
let followFrom = null;
let lastInput = 'pointer'; // 'keyboard' once a key is pressed, 'pointer' once a mouse or finger presses
let pointerDown = false; // the selected character when the library closed, while a new one is coming

// True when the student is using the keys. The focus only moves by itself for them,
// so a mouse or touch student never sees a focus ring or has keys act on a button.
export function byKeys () {
    return lastInput == 'keyboard';
}

export function text (key, formatting) {
    return Localization.localizeWithDefault(key, strings[key] || key, formatting);
}

export function addStrings (more) {
    for (var key in more) {
        strings[key] = more[key];
    }
}

export function announce (str) {
    clearTimeout(announceTimer);
    live.textContent = '';
    announceTimer = setTimeout(function () {
        live.textContent = str;
    }, 50);
}

// Does what a click or a tap does: the same events, at the middle of the element
export function press (el) {
    var box = el.getBoundingClientRect();
    var x = box.left + (box.width / 2);
    var y = box.top + (box.height / 2);
    ['mousedown', 'mouseup', 'click'].forEach(function (type) {
        el.dispatchEvent(new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: x,
            clientY: y,
            button: 0
        }));
    });
}

// Stands in for a mouse event where a handler only needs to stop one
export function fakeEvent (el) {
    return {
        target: el,
        preventDefault: function () {},
        stopPropagation: function () {}
    };
}

export function isActivate (e) {
    return !e.repeat && ((e.key == 'Enter') || (e.key == ' ') || (e.key == 'Spacebar'));
}

export function hasModifier (e) {
    return e.altKey || e.ctrlKey || e.metaKey;
}

// Where an arrow, Home or End key leads in a row of count things, or -1 for other keys
export function rowKey (e, index, count) {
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
export function byKeyboard (el) {
    try {
        return el.matches(':focus-visible');
    } catch (e) {
        return true; // browsers without :focus-visible
    }
}

// A focusable element with a name; data-kb gives it the keyboard focus ring.
// The class attribute is left alone: the editor rewrites it to show state.
export function name (el, role, label) {
    el.setAttribute('role', role);
    el.setAttribute('aria-label', label);
    el.setAttribute('data-kb', '');
    if (!el.hasAttribute('tabindex')) {
        el.setAttribute('tabindex', '0');
    }
}

// A button that Enter and Space press; act defaults to a click
export function button (el, key, act) {
    if (!el) {
        return;
    }
    name(el, 'button', text(key));
    if (el.kbButton) {
        return;
    }
    el.kbButton = true;
    el.addEventListener('keydown', function (e) {
        if (!isActivate(e) || hasModifier(e)) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        (act || press)(el, e);
    });
}

// Text read by a screen reader with the element it describes
export function help (el, key) {
    var id = (el.id || 'kb' + Math.floor(Math.random() * 1e9)) + 'help';
    var div = gn(id) || newHTML('div', 'kbonly', document.body);
    div.setAttribute('id', id);
    div.textContent = text(key);
    el.setAttribute('aria-describedby', id);
}

// The keys that work, shown while the element has keyboard focus
export function hint (el, parent, key) {
    var div = newHTML('div', 'kbhint', parent);
    div.setAttribute('aria-hidden', 'true');
    div.textContent = text(key);
    el.addEventListener('focus', function () {
        div.className = byKeyboard(el) ? 'kbhint on' : 'kbhint';
    });
    el.addEventListener('blur', function () {
        div.className = 'kbhint';
    });
    return div;
}

// Keeps Tab inside a dialog
export function trapTab (e, dialog) {
    if (e.key != 'Tab') {
        return;
    }
    var list = Array.prototype.filter.call(dialog.querySelectorAll('[tabindex="0"], input'), function (el) {
        return el.offsetParent && (el.style.visibility != 'hidden') && !el.closest('[aria-hidden="true"]');
    });
    if (list.length == 0) {
        return;
    }
    var i = list.indexOf(document.activeElement);
    var n = e.shiftKey ? ((i <= 0) ? list.length - 1 : i - 1) : ((i + 1) % list.length);
    e.preventDefault();
    list[n].focus();
}

// The current character; none before the project has a page
function currentSprite () {
    return ScratchJr.stage.currentPage ? ScratchJr.getSprite() : undefined;
}

function watch (el, fcn, options) {
    if (el) {
        new MutationObserver(fcn).observe(el, options);
    }
}

export default class EditorKeyboard {
    static setup () {
        live = newHTML('div', 'kbonly', document.body);
        live.setAttribute('role', 'status');

        ['pointerdown', 'mousedown', 'touchstart'].forEach(function (type) {
            document.addEventListener(type, function (e) {
                // press() sends mouse events too; only a real mouse or finger counts
                if (e.isTrusted) {
                    pointerDown = true;
                    lastInput = 'pointer';
                }
            }, true);
        });
        ['pointerup', 'mouseup', 'touchend', 'touchcancel'].forEach(function (type) {
            document.addEventListener(type, function (e) {
                if (e.isTrusted) {
                    pointerDown = false;
                }
            }, true);
        });
        document.addEventListener('keydown', function () {
            lastInput = 'keyboard';
        }, true);
        // These elements could not take the focus before; a click or tap on them
        // leaves it where a click on them always did
        document.addEventListener('focusin', function (e) {
            if (pointerDown && e.target.hasAttribute && e.target.hasAttribute('data-kb')) {
                e.target.blur();
            }
        }, true);

        EditorKeyboard.topBar();
        EditorKeyboard.setupCharacters();
        EditorKeyboard.setupPages();
        EditorKeyboard.setupStage();
        EditorKeyboard.setupLibrary();
        EditorKeyboard.setupRecorder();

        document.addEventListener('focusin', function (e) {
            if (gn('spritecc').contains(e.target)) {
                region = 'characters';
            } else if (gn('pagecc').contains(e.target)) {
                region = 'pages';
                pageFocus = e.target.owner || null;
            } else {
                region = null;
            }
        });
        document.addEventListener('keydown', EditorKeyboard.anywhereKeyDown);

        // The paint editor is laid out after the project loads, so set it up when it opens
        watch(gn('paintframe'), EditorKeyboard.paintChanged, {
            attributes: true,
            attributeFilter: ['class']
        });
    }

    static anywhereKeyDown (e) {
        var el = document.activeElement;
        if ((e.key == 'Escape') && ScratchJr.inFullscreen && el && el.hasAttribute('data-kb')) {
            e.preventDefault();
            ScratchJr.quitFullScreen(fakeEvent(gn('full')));
            gn('full').focus();
            announce(text('KEYBOARD_FULL_SCREEN'));
        }
    }

    //////////////////////////////////////////
    // Top bar and the other buttons
    //////////////////////////////////////////

    static topBar () {
        button(gn('flip'), 'KEYBOARD_HOME');
        button(gn('full'), 'KEYBOARD_FULL_SCREEN', EditorKeyboard.fullScreen);
        button(gn('grid'), 'KEYBOARD_GRID');
        button(gn('setbkg'), 'KEYBOARD_CHANGE_BACKGROUND', EditorKeyboard.openLibrary);
        button(gn('addtext'), 'KEYBOARD_ADD_TEXT');
        button(gn('resetall'), 'KEYBOARD_RESET');
        button(gn('go'), 'KEYBOARD_GREEN_FLAG', EditorKeyboard.go);
        button(gn('save'), 'KEYBOARD_SAVE');
        button(gn('projectinfo'), 'KEYBOARD_PROJECT_INFO', EditorKeyboard.openInfo);
        if (gn('infobox')) {
            var done = gn('infobox').querySelector('.paintdone');
            button(done, 'KEYBOARD_DONE', function () {
                press(done);
                gn('projectinfo').focus();
            });
            gn('infobox').setAttribute('role', 'dialog');
            gn('infobox').setAttribute('aria-label', text('KEYBOARD_PROJECT_INFO'));
            // Closed, the box is only faded out; keep Tab and screen readers out of it
            var infoShown = function () {
                gn('infobox').inert = gn('infobox').className.indexOf(' in') < 0;
            };
            watch(gn('infobox'), infoShown, {
                attributes: true,
                attributeFilter: ['class']
            });
            infoShown();
            gn('infobox').addEventListener('keydown', function (e) {
                if (gn('infobox').className.indexOf(' in') > -1) {
                    trapTab(e, gn('infobox'));
                }
            });
        }
        button(gn('id_undo'), 'KEYBOARD_UNDO');
        button(gn('id_redo'), 'KEYBOARD_REDO');
        button(UI.nextpage, 'KEYBOARD_NEXT_PAGE');
        button(UI.prevpage, 'KEYBOARD_PREVIOUS_PAGE');
        var ids = ['go', 'full', 'grid', 'id_undo', 'id_redo'];
        for (var i = 0; i < ids.length; i++) {
            watch(gn(ids[i]), EditorKeyboard.updateButtons, {
                attributes: true,
                attributeFilter: ['class']
            });
        }
        watch(UI.nextpage, EditorKeyboard.updateButtons, {
            attributes: true,
            attributeFilter: ['class']
        });
        watch(UI.prevpage, EditorKeyboard.updateButtons, {
            attributes: true,
            attributeFilter: ['class']
        });
        EditorKeyboard.updateButtons();
    }

    // Names and states that follow the look of the buttons
    static updateButtons () {
        var go = gn('go');
        var full = gn('full');
        var flag = go.className.indexOf('go on') > -1;
        go.setAttribute('aria-label', text(flag ? 'KEYBOARD_GREEN_FLAG' : 'KEYBOARD_STOP'));
        if (full) {
            full.setAttribute('aria-label',
                text(ScratchJr.inFullscreen ? 'KEYBOARD_LEAVE_FULL_SCREEN' : 'KEYBOARD_FULL_SCREEN'));
        }
        gn('grid').setAttribute('aria-pressed', Grid.hidden ? 'false' : 'true');
        ['id_undo', 'id_redo'].forEach(function (id) {
            var off = gn(id).className.indexOf('enable') < 0;
            gn(id).setAttribute('aria-disabled', off ? 'true' : 'false');
        });
        [UI.nextpage, UI.prevpage].forEach(function (el) {
            var on = ScratchJr.inFullscreen && (el.className.indexOf(' on') > -1);
            el.setAttribute('tabindex', on ? '0' : '-1');
            el.setAttribute('aria-hidden', on ? 'false' : 'true');
        });
    }

    static go (el) {
        var start = ScratchJr.runtime.inactive();
        press(el);
        announce(text(start ? 'KEYBOARD_STARTED' : 'KEYBOARD_STOPPED'));
    }

    // Entering and leaving full screen moves the buttons, which drops the focus
    static fullScreen (el) {
        press(el);
        gn('full').focus();
        EditorKeyboard.updateButtons();
        if (ScratchJr.inFullscreen) {
            announce(text('KEYBOARD_FULL_SCREEN_ON'));
        }
    }

    static openInfo (el) {
        press(el);
        var box = gn('infobox');
        var field = box.querySelector('input') || box.querySelector('.paintdone');
        if (field) {
            setTimeout(function () {
                field.focus();
            }, 50);
        }
    }

    //////////////////////////////////////////
    // Characters
    //////////////////////////////////////////

    static setupCharacters () {
        var cc = gn('spritecc');
        cc.setAttribute('role', 'listbox');
        cc.setAttribute('aria-label', text('KEYBOARD_CHARACTERS'));
        help(cc, 'KEYBOARD_HELP_CHARACTERS');
        // The scrolling box would be a tab stop of its own
        cc.parentNode.setAttribute('tabindex', '-1');
        cc.addEventListener('keydown', EditorKeyboard.characterKeyDown);
        button(document.querySelector('#library .addsprite'), 'KEYBOARD_ADD_CHARACTER', EditorKeyboard.openLibrary);
        watch(cc, EditorKeyboard.refreshCharacters, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['class']
        });
        EditorKeyboard.refreshCharacters();
    }

    static characters () {
        var cc = gn('spritecc');
        var res = [];
        for (var i = 0; i < cc.childElementCount; i++) {
            if (cc.childNodes[i].type == 'spritethumb') {
                res.push(cc.childNodes[i]);
            }
        }
        return res;
    }

    static refreshCharacters () {
        var list = EditorKeyboard.characters();
        var current = currentSprite();
        var stop = null;
        for (var i = 0; i < list.length; i++) {
            var th = list[i];
            var spr = gn(th.owner) ? gn(th.owner).owner : null;
            var selected = !!current && (th.owner == current.id);
            name(th, 'option', spr ? spr.name : '');
            th.setAttribute('aria-selected', selected ? 'true' : 'false');
            th.setAttribute('tabindex', '-1');
            if (selected) {
                stop = th;
            }
        }
        stop = stop || list[0];
        if (stop) {
            stop.setAttribute('tabindex', '0');
        }
        if ((followFrom != null) && stop && (stop.getAttribute('aria-selected') == 'true') &&
            (stop.owner != followFrom)) {
            followFrom = null;
            stop.focus();
            return;
        }
        // A rebuilt list loses the focus; give it back
        if (byKeys() && (region == 'characters') && stop && !gn('spritecc').contains(document.activeElement) &&
            ((document.activeElement == document.body) || !document.activeElement)) {
            stop.focus();
        }
    }

    static characterKeyDown (e) {
        if (ScratchJr.onHold) {
            return;
        }
        var list = EditorKeyboard.characters();
        var index = list.indexOf(e.target);
        if (index < 0) {
            return;
        }
        var th = list[index];
        var editable = ScratchJr.isEditable();
        if (isActivate(e) && editable) {
            e.preventDefault();
            EditorKeyboard.select(th);
            UI.putInPaintEditor(fakeEvent(th));
            return;
        }
        if (((e.key == 'Delete') || (e.key == 'Backspace')) && editable) {
            e.preventDefault();
            var spr = gn(th.owner).owner;
            ScratchJr.clearSelection();
            ScratchJr.stage.removeSprite(spr);
            announce(text('KEYBOARD_REMOVED_CHARACTER', {
                NAME: spr.name
            }));
            var next = EditorKeyboard.characters();
            (next.length ? next[Math.min(index, next.length - 1)] :
                document.querySelector('#library .addsprite')).focus();
            return;
        }
        var n = hasModifier(e) ? -1 : rowKey(e, index, list.length);
        if (n < 0) {
            return;
        }
        e.preventDefault();
        EditorKeyboard.select(list[n]);
        list[n].focus();
    }

    static select (th) {
        if (currentSprite() && (currentSprite().id == th.owner)) {
            return;
        }
        ScratchAudio.sndFX('tap.wav');
        ScratchJr.clearSelection();
        Thumbs.clickOnSprite(fakeEvent(th), th);
        UI.spriteInView(gn(th.owner).owner);
    }

    static openLibrary (el) {
        returnTo = el;
        press(el);
    }

    //////////////////////////////////////////
    // Pages
    //////////////////////////////////////////

    static setupPages () {
        var pc = gn('pagecc');
        pc.setAttribute('role', 'listbox');
        pc.setAttribute('aria-label', text('KEYBOARD_PAGES'));
        help(pc, 'KEYBOARD_HELP_PAGES');
        pc.addEventListener('keydown', EditorKeyboard.pageKeyDown);
        watch(pc, EditorKeyboard.refreshPages, {
            childList: true,
            attributes: true,
            attributeFilter: ['class'],
            subtree: true
        });
        EditorKeyboard.refreshPages();
    }

    static pageThumbs () {
        var pc = gn('pagecc');
        var res = [];
        for (var i = 0; i < pc.childElementCount; i++) {
            if (pc.childNodes[i].type == 'pagethumb') {
                res.push(pc.childNodes[i]);
            }
        }
        return res;
    }

    static refreshPages () {
        var list = EditorKeyboard.pageThumbs();
        var stop = null;
        var current = null;
        for (var i = 0; i < list.length; i++) {
            var th = list[i];
            var selected = !!ScratchJr.stage.currentPage && (th.owner == ScratchJr.stage.currentPage.id);
            name(th, 'option', text('KEYBOARD_PAGE', {
                N: i + 1
            }));
            th.setAttribute('aria-selected', selected ? 'true' : 'false');
            th.setAttribute('tabindex', '-1');
            if (selected) {
                current = th;
            }
            if (th.owner == pageFocus) {
                stop = th;
            }
        }
        stop = stop || current || list[0];
        if (stop) {
            stop.setAttribute('tabindex', '0');
        }
        button(gn('emptypage'), 'KEYBOARD_ADD_PAGE');
        if (byKeys() && (region == 'pages') && stop && !gn('pagecc').contains(document.activeElement)) {
            stop.focus();
        }
    }

    static pageKeyDown (e) {
        if (ScratchJr.onHold) {
            return;
        }
        var list = EditorKeyboard.pageThumbs();
        var index = list.indexOf(e.target);
        if (index < 0) {
            return;
        }
        var th = list[index];
        var editable = ScratchJr.isEditable();
        if (isActivate(e)) {
            e.preventDefault();
            ScratchJr.clearSelection();
            pageFocus = th.owner;
            Thumbs.clickOnPage(fakeEvent(th), th.owner);
            announce(text('KEYBOARD_ON_PAGE', {
                N: index + 1,
                COUNT: list.length
            }));
            return;
        }
        if (((e.key == 'Delete') || (e.key == 'Backspace')) && editable && (list.length > 1)) {
            e.preventDefault();
            ScratchJr.clearSelection();
            pageFocus = list[(index == 0) ? 1 : index - 1].owner;
            ScratchJr.stage.deletePage(th.owner);
            announce(text('KEYBOARD_PAGE_REMOVED', {
                N: index + 1
            }));
            return;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey && editable && ((e.key == 'ArrowUp') || (e.key == 'ArrowDown'))) {
            e.preventDefault();
            EditorKeyboard.movePage(index, (e.key == 'ArrowUp') ? index - 1 : index + 1);
            return;
        }
        var n = hasModifier(e) ? -1 : rowKey(e, index, list.length);
        if (n < 0) {
            return;
        }
        e.preventDefault();
        list[index].setAttribute('tabindex', '-1');
        list[n].setAttribute('tabindex', '0');
        pageFocus = list[n].owner;
        list[n].focus();
    }

    // Same changes as Thumbs.dropPage
    static movePage (from, to) {
        var pages = ScratchJr.stage.pages;
        if ((to < 0) || (to >= pages.length)) {
            return;
        }
        var page = pages[from];
        var oldlist = ScratchJr.stage.getPagesID();
        ScratchJr.storyStart('EditorKeyboard.movePage');
        pages.splice(from, 1);
        pages.splice(to, 0, page);
        pageFocus = page.id;
        ScratchAudio.sndFX('snap.wav');
        Thumbs.updatePages();
        ScratchJr.stage.renumberPageBlocks(oldlist);
        if (Palette.numcat == 5) {
            Palette.selectCategory(5);
        }
        Undo.record({
            action: 'pageorder',
            who: page.id,
            where: page.id
        });
        EditorKeyboard.refreshPages();
        announce(text('KEYBOARD_PAGE_MOVED', {
            N: to + 1
        }));
    }

    //////////////////////////////////////////
    // Stage
    //////////////////////////////////////////

    static setupStage () {
        var stage = gn('stage');
        stage.setAttribute('role', 'application');
        stage.setAttribute('tabindex', '0');
        stage.setAttribute('data-kb', '');
        help(stage, 'KEYBOARD_HELP_STAGE');
        hint(stage, gn('stageframe'), 'KEYBOARD_HINT_STAGE');
        stage.addEventListener('focus', EditorKeyboard.nameStage);
        stage.addEventListener('keydown', EditorKeyboard.stageKeyDown);
        EditorKeyboard.nameStage();
    }

    static nameStage () {
        var spr = currentSprite();
        var n = ScratchJr.stage.currentPage ? ScratchJr.stage.pages.indexOf(ScratchJr.stage.currentPage) + 1 : 1;
        gn('stage').setAttribute('aria-label', text(spr ? 'KEYBOARD_STAGE' : 'KEYBOARD_STAGE_EMPTY', {
            N: n,
            NAME: spr ? spr.name : ''
        }));
    }

    static stageKeyDown (e) {
        if (ScratchJr.onHold || (e.target != gn('stage')) || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        var spr = currentSprite();
        var dirs = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1]
        };
        if (dirs[e.key]) {
            e.preventDefault();
            if (!spr) {
                announce(text('KEYBOARD_NO_CHARACTER'));
                return;
            }
            var step = e.shiftKey ? 4 : Grid.size;
            EditorKeyboard.moveSprite(spr, dirs[e.key][0] * step, dirs[e.key][1] * step);
            return;
        }
        if (isActivate(e) && spr) {
            e.preventDefault();
            ScratchJr.stage.clickOnSprite(fakeEvent(gn('stage')), spr);
        }
    }

    // Same change as dragging the character on the stage (Stage.mouseMove and Stage.mouseUp)
    static moveSprite (spr, dx, dy) {
        var delta = ScratchJr.stage.wrapDelta(spr, {
            x: dx,
            y: dy
        });
        spr.xcoor += delta.x;
        spr.ycoor += delta.y;
        spr.render();
        ScratchJr.changed = true;
        Grid.updateCursor();
        // Saving the new home and redrawing the page thumbnails waits for the keys to stop
        clearTimeout(moveTimer);
        moveTimer = setTimeout(function () {
            ScratchJr.stage.moveElementBy(spr);
        }, 400);
        announce(text('KEYBOARD_STAGE_POSITION', {
            NAME: spr.name,
            X: Math.round((spr.xcoor + (Grid.size / 2)) / Grid.size),
            Y: 15 - Math.round((spr.ycoor - (Grid.size / 2)) / Grid.size)
        }));
    }

    //////////////////////////////////////////
    // Library
    //////////////////////////////////////////

    static setupLibrary () {
        var lib = gn('libframe');
        lib.setAttribute('role', 'dialog');
        var buttons = lib.querySelector('.bkgbuttons');
        button(gn('library_paintme'), 'KEYBOARD_PAINT_NEW');
        button(gn('okbut'), 'KEYBOARD_OK', EditorKeyboard.closeLibraryWith);
        button(buttons.querySelector('.cancelicon'), 'KEYBOARD_CANCEL', EditorKeyboard.closeLibraryWith);
        lib.addEventListener('keydown', EditorKeyboard.libraryKeyDown);
        watch(lib, EditorKeyboard.libraryChanged, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });
    }

    static libraryOpen () {
        return gn('libframe').className.indexOf('appear') > -1 &&
            gn('libframe').className.indexOf('disappear') < 0;
    }

    static libraryItems () {
        var area = gn('scrollarea');
        return area ? Array.prototype.slice.call(area.querySelectorAll('.assetbox')) : [];
    }

    static libraryChanged () {
        var lib = gn('libframe');
        if (!EditorKeyboard.libraryOpen()) {
            lib.kbWasOpen = false;
            return;
        }
        var costumes = gn('okbut').onclick == Library.closeSpriteSelection;
        lib.setAttribute('aria-label', text(costumes ? 'KEYBOARD_LIBRARY_CHARACTERS' : 'KEYBOARD_LIBRARY_BACKGROUNDS'));
        var area = gn('scrollarea');
        if (area && !area.getAttribute('role')) {
            area.setAttribute('role', 'listbox');
            area.setAttribute('aria-label', lib.getAttribute('aria-label'));
            help(area, 'KEYBOARD_HELP_LIBRARY');
        }
        var items = EditorKeyboard.libraryItems();
        var stop = null;
        for (var i = 0; i < items.length; i++) {
            var tb = items[i];
            var selected = tb.className == 'assetbox on';
            var label = tb.fieldname ? tb.fieldname : text('KEYBOARD_LIBRARY_ITEM', {
                N: i + 1
            });
            if (tb.getAttribute('aria-label') != label) {
                name(tb, 'option', label);
            }
            if (tb.getAttribute('aria-selected') != (selected ? 'true' : 'false')) {
                tb.setAttribute('aria-selected', selected ? 'true' : 'false');
            }
            if (tb == document.activeElement || (!stop && selected)) {
                stop = tb;
            }
        }
        stop = stop || items[0];
        for (var j = 0; j < items.length; j++) {
            var tab = (items[j] == stop) ? '0' : '-1';
            if (items[j].getAttribute('tabindex') != tab) {
                items[j].setAttribute('tabindex', tab);
            }
        }
        if (!lib.kbWasOpen && stop) {
            lib.kbWasOpen = true;
            if (byKeys()) {
                stop.focus();
            }
        }
    }

    static libraryKeyDown (e) {
        if (!EditorKeyboard.libraryOpen()) {
            return;
        }
        if (e.key == 'Escape') {
            e.preventDefault();
            EditorKeyboard.closeLibraryWith(gn('libframe').querySelector('.cancelicon'));
            return;
        }
        trapTab(e, gn('libframe'));
        var items = EditorKeyboard.libraryItems();
        var index = items.indexOf(e.target);
        if (index < 0) {
            return;
        }
        if (isActivate(e)) {
            e.preventDefault();
            var closes = items[index].className == 'assetbox on';
            press(items[index]);
            if (closes) {
                EditorKeyboard.libraryClosed();
            }
            return;
        }
        // Rows of thumbnails: up and down go a row at a time
        var perRow = Math.max(1, Math.round(gn('scrollarea').offsetWidth / items[0].offsetWidth));
        var n = -1;
        if (!hasModifier(e)) {
            if (e.key == 'ArrowUp') {
                n = Math.max(index - perRow, 0);
            } else if (e.key == 'ArrowDown') {
                n = Math.min(index + perRow, items.length - 1);
            } else {
                n = rowKey(e, index, items.length);
            }
        }
        if (n < 0) {
            return;
        }
        e.preventDefault();
        items[index].setAttribute('tabindex', '-1');
        items[n].setAttribute('tabindex', '0');
        items[n].focus();
    }

    static closeLibraryWith (el) {
        press(el);
        EditorKeyboard.libraryClosed();
        if (el.className == 'cancelicon') {
            followFrom = null; // nothing is coming
        }
    }

    static libraryClosed () {
        if (EditorKeyboard.libraryOpen()) {
            return; // OK with nothing chosen, or the paint editor opened from the library
        }
        var back = returnTo;
        returnTo = null;
        // A character added from the library is made a moment later; the list
        // moves the focus to it when it becomes the selected one
        if (back && back.closest('#library')) {
            var sel = currentSprite();
            followFrom = sel ? sel.id : '';
        }
        if (back && back.offsetParent) {
            back.focus();
        } else {
            gn('stage').focus();
        }
    }

    //////////////////////////////////////////
    // Paint editor
    //////////////////////////////////////////

    static paintChanged () {
        var open = gn('paintframe').className.indexOf('appear') > -1 &&
            gn('paintframe').className.indexOf('disappear') < 0;
        if (open) {
            if (!returnTo) {
                returnTo = document.activeElement;
            }
            PaintKeyboard.opened();
            return;
        }
        var back = returnTo;
        returnTo = null;
        if (!byKeys()) {
            return;
        }
        // The editor is shown again a moment after the paint editor closes. A character
        // painted from the list or added from the library is the one selected now.
        setTimeout(function () {
            var current = EditorKeyboard.characters().filter(function (th) {
                return th.getAttribute('tabindex') == '0';
            })[0];
            var fromList = back && back.closest && back.closest('#library');
            if (fromList && current) {
                current.focus();
            } else if (back && back.focus && back.offsetParent) {
                back.focus();
            } else if (current) {
                current.focus();
            }
        }, 100);
    }

    //////////////////////////////////////////
    // Sound recorder
    //////////////////////////////////////////

    static setupRecorder () {
        var dialog = gn('recorddialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-label', text('KEYBOARD_RECORDER'));
        button(gn('id_record'), 'KEYBOARD_RECORD');
        button(gn('id_stop'), 'KEYBOARD_STOP_SOUND');
        button(gn('id_play'), 'KEYBOARD_PLAY');
        button(dialog.querySelector('.recorddone'), 'KEYBOARD_SAVE_SOUND', EditorKeyboard.saveSound);
        gn('id_record').setAttribute('aria-pressed', 'false');
        gn('id_play').setAttribute('aria-pressed', 'false');
        dialog.addEventListener('keydown', function (e) {
            if (dialog.className.indexOf(' in') > -1) {
                trapTab(e, dialog);
            }
        });
        // The buttons show the state with their class; that is also when it changes
        // by itself (the 30 second limit, the end of the sound)
        watch(gn('id_record').childNodes[0], function () {
            EditorKeyboard.recorderState('id_record', 'KEYBOARD_RECORDING', 'KEYBOARD_RECORDING_STOPPED');
        }, {
            attributes: true,
            attributeFilter: ['class']
        });
        watch(gn('id_play').childNodes[0], function () {
            EditorKeyboard.recorderState('id_play', 'KEYBOARD_PLAYING', 'KEYBOARD_PLAYING_DONE');
        }, {
            attributes: true,
            attributeFilter: ['class']
        });
        watch(dialog, EditorKeyboard.recorderShown, {
            attributes: true,
            attributeFilter: ['class']
        });
        dialog.inert = true;
        watch(gn('soundcontrols'), function () {
            var off = gn('soundcontrols').style.filter.indexOf('50%') > -1;
            ['id_record', 'id_stop', 'id_play'].forEach(function (id) {
                gn(id).setAttribute('aria-disabled', off ? 'true' : 'false');
            });
        }, {
            attributes: true,
            attributeFilter: ['style']
        });
    }

    static recorderState (id, onKey, offKey) {
        var on = gn(id).childNodes[0].className.indexOf(' on') > -1;
        if (gn(id).getAttribute('aria-pressed') == (on ? 'true' : 'false')) {
            return;
        }
        gn(id).setAttribute('aria-pressed', on ? 'true' : 'false');
        if (gn('recorddialog').className.indexOf(' in') > -1) {
            announce(text(on ? onKey : offKey));
        }
    }

    static recorderShown () {
        var dialog = gn('recorddialog');
        var open = dialog.className.indexOf(' in') > -1;
        dialog.inert = !open; // closed, it is only moved off the screen
        if (open && !dialog.kbOpen) {
            dialog.kbOpen = true;
            returnTo = document.activeElement;
            if (byKeys()) {
                gn('id_record').focus();
            }
        } else if (!open && dialog.kbOpen) {
            dialog.kbOpen = false;
            var back = returnTo;
            returnTo = null;
            announce(text('KEYBOARD_RECORDER_CLOSED'));
            // The palette is redrawn with the new sound; go back to it
            setTimeout(function () {
                if (!byKeys()) {
                    return;
                }
                var mic = gn('palette').querySelector('[data-record]');
                var target = (back && back.offsetParent) ? back : mic;
                if (target) {
                    target.focus();
                }
            }, 400);
        }
    }

    static saveSound (el) {
        press(el);
    }
}
