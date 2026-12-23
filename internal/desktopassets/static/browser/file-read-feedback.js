/** A replaced selection is not a connection failure in the newly selected file. */
export function fileReadContextCurrent(original, current) {
    return original.identity === current.identity && original.view === current.view
        && original.choice === current.choice && original.path === current.path;
}
//# sourceMappingURL=file-read-feedback.js.map