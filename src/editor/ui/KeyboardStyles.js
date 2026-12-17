//////////////////////////////////////////////////
//  Styles for keyboard and screen reader access (BlockKeyboard, EditorKeyboard,
//  PaintKeyboard). They ship in the bundle because codehs.com serves the bundle
//  with an older css/editor.css: there the help for screen readers showed as text.
//////////////////////////////////////////////////

import {scaleMultiplier} from '../../utils/lib';

export default function addKeyboardStyles () {
    var style = document.createElement('style');
    style.textContent = `
    /* Keyboard access to the blocks (BlockKeyboard.js) */

    .kbonly {
        position: absolute;
        width: 1px;
        height: 1px;
        margin: -1px;
        padding: 0px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
    }

    #selectors [role="tab"]:focus,
    #palette [role="button"]:focus,
    #scriptscontainer [role="button"]:focus,
    .ddchoice:focus,
    #scripts:focus {
        outline: none;
    }

    #selectors [role="tab"]:focus-visible,
    #palette [role="button"]:focus-visible,
    #scriptscontainer [role="button"]:focus-visible,
    .ddchoice:focus-visible {
        outline: ${3 * scaleMultiplier}px solid #1B2A34;
        outline-offset: ${1 * scaleMultiplier}px;
        -webkit-border-radius: ${8 * scaleMultiplier}px;
        box-shadow: 0 0 0 ${6 * scaleMultiplier}px #ffffff;
        z-index: 20;
    }

    #scripts:focus-visible {
        outline: ${3 * scaleMultiplier}px solid #1B2A34;
        outline-offset: ${-3 * scaleMultiplier}px;
    }

    /* Where a block added from the palette will go */
    #scriptscontainer .kbanchor {
        outline: ${3 * scaleMultiplier}px dashed #1B2A34;
        outline-offset: ${1 * scaleMultiplier}px;
        -webkit-border-radius: ${8 * scaleMultiplier}px;
    }

    /* A block picked up with the keyboard */
    #scriptscontainer .kbmoving:focus-visible,
    #scriptscontainer .kbmoving {
        outline: ${4 * scaleMultiplier}px dashed #0D50AB;
        outline-offset: ${2 * scaleMultiplier}px;
        -webkit-border-radius: ${8 * scaleMultiplier}px;
        box-shadow: 0 0 0 ${8 * scaleMultiplier}px #ffffff;
        z-index: 20;
    }

    .kbhint {
        display: none;
        position: absolute;
        left: ${8 * scaleMultiplier}px;
        bottom: ${8 * scaleMultiplier}px;
        padding: ${4 * scaleMultiplier}px ${10 * scaleMultiplier}px;
        -webkit-border-radius: ${6 * scaleMultiplier}px;
        background: #1B2A34;
        color: #ffffff;
        font-family: Helvetica, Arial, sans-serif;
        font-size: ${13 * scaleMultiplier}px;
        line-height: ${18 * scaleMultiplier}px;
        pointer-events: none;
        z-index: 30;
    }

    .kbhint.on {
        display: block;
    }

    /* Keyboard access to the rest of the editor (EditorKeyboard.js, PaintKeyboard.js) */

    [data-kb]:focus,
    #stage:focus,
    #maincanvas:focus {
        outline: none;
    }

    [data-kb]:focus-visible {
        outline: ${3 * scaleMultiplier}px solid #1B2A34;
        outline-offset: ${2 * scaleMultiplier}px;
        box-shadow: 0 0 0 ${6 * scaleMultiplier}px #ffffff;
    }

    #stage:focus-visible,
    #maincanvas:focus-visible {
        outline: ${4 * scaleMultiplier}px solid #1B2A34;
        outline-offset: ${2 * scaleMultiplier}px;
    }

    /* The character and page lists clip what is drawn outside them */
    #spritecc [data-kb]:focus-visible,
    #pagecc [data-kb]:focus-visible {
        outline-offset: ${-4 * scaleMultiplier}px;
        box-shadow: none;
    }
`;
    document.head.appendChild(style);
}
