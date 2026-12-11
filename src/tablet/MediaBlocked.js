// Picture-first notice for when the browser won't give us the microphone or camera.
// Young students can't read a permission error, so the crossed-out picture carries the
// meaning and the short line underneath tells a teacher what to do.

import { newHTML, setProps, absoluteURL } from "../utils/lib";

const icons = {
    microphone: "assets/lib/mic.svg",
    camera: "assets/paint/cameraSnap.svg",
};

const slash =
    '<svg viewBox="0 0 100 100" style="position:absolute;left:0;top:0;width:100%;height:100%">' +
    '<circle cx="50" cy="50" r="44" fill="none" stroke="#E0332E" stroke-width="9"/>' +
    '<line x1="19" y1="19" x2="81" y2="81" stroke="#E0332E" stroke-width="9"/></svg>';

// device is "microphone" or "camera"; err is what getUserMedia rejected with.
export function mediaBlockedMessage(err, device) {
    const name = device.charAt(0).toUpperCase() + device.slice(1);
    // CodeHS turns media off per class by replacing getUserMedia with a function that
    // rejects with "Microphone disabled for your class." (it blocks the camera too).
    if (err && /disabled for your class/i.test(err.message)) {
        return name + " disabled for your class.";
    }
    switch (err && err.name) {
        case "NotAllowedError":
        case "SecurityError":
            return (
                name +
                " is blocked. Teacher: click the icon left of the web address and allow the " +
                device +
                "."
            );
        case "NotFoundError":
        case "OverconstrainedError":
            return "No " + device + " found on this device.";
        default:
            return (
                name +
                " is not working. Close other apps that use it, then try again."
            );
    }
}

export function newMediaBlockedNotice(parent, device, message, size) {
    const box = newHTML("div", "mediablocked", parent);
    setProps(box.style, {
        textAlign: "center",
        fontFamily: "Helvetica, Arial, sans-serif",
        fontWeight: "bold",
        color: "#355D7C",
        fontSize: Math.max(12, Math.round(size / 5)) + "px",
        lineHeight: "1.25",
    });
    const picture = newHTML("div", null, box);
    setProps(picture.style, {
        position: "relative",
        width: size + "px",
        height: size + "px",
        margin: "0 auto",
        background:
            "url(" + absoluteURL(icons[device]) + ") no-repeat center / 70%",
    });
    picture.innerHTML = slash;
    const text = newHTML("p", null, box);
    setProps(text.style, { margin: "0.4em 0.6em 0" });
    text.textContent = message;
    return box;
}
