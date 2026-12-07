/**
 * Utility functions for chat input component
 */
/* eslint-disable no-param-reassign */

const CLIPBOARD_IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
};

/**
 * Screenshots and copied images are often exposed only via
 * `clipboardData.items` (not `clipboardData.files`). Normalize unnamed
 * clipboard files so validation and loading UI have stable labels.
 */
export function normalizePastedFile(file: File): File {
  if (file.name.trim()) {
    return file;
  }

  const extension =
    CLIPBOARD_IMAGE_EXTENSIONS[file.type] ??
    (file.type.startsWith("image/") ? "png" : "bin");

  return new File([file], `pasted-image-${Date.now()}.${extension}`, {
    type: file.type,
    lastModified: file.lastModified,
  });
}

export function partitionImagesForUpload(
  images: File[],
  markedUploadAsFileNames: readonly string[],
): { imagesToEmbed: File[]; imagesAsFiles: File[] } {
  const marked = new Set(markedUploadAsFileNames);
  const imagesToEmbed: File[] = [];
  const imagesAsFiles: File[] = [];

  for (const image of images) {
    if (marked.has(image.name)) {
      imagesAsFiles.push(image);
    } else {
      imagesToEmbed.push(image);
    }
  }

  return { imagesToEmbed, imagesAsFiles };
}

/**
 * Collect files from a paste event, including clipboard image items.
 */
export function getClipboardFiles(clipboardData: DataTransfer): File[] {
  const fromFileList = Array.from(clipboardData.files);
  if (fromFileList.length > 0) {
    return fromFileList.map(normalizePastedFile);
  }

  const fromItems: File[] = [];
  for (let i = 0; i < clipboardData.items.length; i += 1) {
    const item = clipboardData.items[i];
    if (item.kind !== "file") {
      continue;
    }
    const file = item.getAsFile();
    if (file) {
      fromItems.push(normalizePastedFile(file));
    }
  }

  return fromItems;
}
/**
 * Check if contentEditable element is truly empty
 */
export const isContentEmpty = (element: HTMLDivElement | null): boolean => {
  if (!element) {
    return true;
  }
  const text = element.innerText || element.textContent || "";
  return text.trim() === "";
};

/**
 * Clear empty content from contentEditable element for placeholder display
 */
export const clearEmptyContent = (element: HTMLDivElement | null): void => {
  if (element && isContentEmpty(element)) {
    element.innerHTML = "";
    element.textContent = "";
  }
};

/**
 * Get text content from contentEditable element
 */
export const getTextContent = (element: HTMLDivElement | null): string =>
  element?.innerText || "";

/**
 * Clear text content from contentEditable element
 */
export const clearTextContent = (element: HTMLDivElement | null): void => {
  if (element) {
    element.textContent = "";
  }
};

/**
 * Clear file input value
 */
export const clearFileInput = (element: HTMLInputElement | null): void => {
  if (element) {
    element.value = "";
  }
};

/**
 * Ensure cursor stays visible when content is scrollable
 */
export const ensureCursorVisible = (element: HTMLElement | null): void => {
  if (!element) {
    return;
  }

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return;
  }

  const range = selection.getRangeAt(0);
  if (!range.getBoundingClientRect || !element.getBoundingClientRect) {
    return;
  }

  const rect = range.getBoundingClientRect();
  const inputRect = element.getBoundingClientRect();

  // If cursor is below the visible area, scroll to show it
  if (rect.bottom > inputRect.bottom) {
    element.scrollTop = element.scrollHeight - element.clientHeight;
  }
};

/**
 * Focus a contentEditable input and place the caret at the end of its text.
 */
export const focusContentEditableAtEnd = (
  element: HTMLElement | null,
): void => {
  if (!element) {
    return;
  }

  element.focus();

  const selection = window.getSelection();
  if (!selection) {
    return;
  }

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  ensureCursorVisible(element);
};

/**
 * Insert text at the caret (or the end when the caret is elsewhere), padded
 * with spaces so it doesn't fuse with neighbouring words.
 */
export const insertTextAtCaret = (
  element: HTMLElement | null,
  text: string,
): void => {
  if (!element) {
    return;
  }

  const selection = window.getSelection();
  if (!selection) {
    return;
  }
  if (selection.rangeCount === 0 || !element.contains(selection.anchorNode)) {
    focusContentEditableAtEnd(element);
  } else {
    element.focus();
  }

  const caret = selection.getRangeAt(0);
  const context = document.createRange();
  context.selectNodeContents(element);
  context.setEnd(caret.startContainer, caret.startOffset);
  const lead = /\S$/.test(context.toString()) ? " " : "";
  context.selectNodeContents(element);
  context.setStart(caret.endContainer, caret.endOffset);
  const trail = /^\S/.test(context.toString()) ? " " : "";

  // Same path as plain-text paste: fires `input`, keeps undo, and is a no-op
  // when the field is read-only.
  document.execCommand("insertText", false, `${lead}${text}${trail}`);
};

/**
 * Replace the input's text and report it as input, so resize, draft saving
 * and submit-button state follow the same path as typing. Nothing is sent.
 */
export const replaceTextContent = (
  element: HTMLElement | null,
  text: string,
): void => {
  if (!element) {
    return;
  }

  element.textContent = text;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  focusContentEditableAtEnd(element);
};

export type ListContinuation =
  | { action: "continue"; marker: string }
  | { action: "end"; length: number };

const LIST_ITEM_PATTERN = /^(\s*)(?:(\d+)([.)])|([-*•]))\s(.*)$/;

/**
 * Decide what Enter does on a list line: start the next item ("2. ", "- "),
 * or, on an item with no text, remove its marker to end the list.
 */
export const getListContinuation = (line: string): ListContinuation | null => {
  const match = LIST_ITEM_PATTERN.exec(line);
  if (!match) {
    return null;
  }
  const [, indent, number, separator, bullet, rest] = match;
  if (!rest.trim()) {
    return { action: "end", length: line.length };
  }
  const marker = bullet ?? `${Number(number) + 1}${separator}`;
  return { action: "continue", marker: `${indent}${marker} ` };
};

/**
 * Text of the line the caret is on, up to the caret. Line breaks in the
 * contentEditable are `<br>` or block elements, which `Range.toString()`
 * drops, so they are rebuilt here. Null when the caret is not in `element`.
 */
export const getLineBeforeCaret = (element: HTMLElement): string | null => {
  const selection = window.getSelection();
  if (
    !selection ||
    selection.rangeCount === 0 ||
    !element.contains(selection.anchorNode)
  ) {
    return null;
  }
  const caret = selection.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(caret.startContainer, caret.startOffset);

  let text = "";
  const walker = document.createTreeWalker(
    before.cloneContents(),
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
    } else if (node.nodeName === "BR" || node.nodeName === "DIV") {
      text += "\n";
    }
  }
  return text.slice(text.lastIndexOf("\n") + 1);
};
