const fs = require('fs/promises');
const path = require('path');
const config = require('../../config');
const { AppError } = require('../../utils');

/** "day-01-how-llms-work.pdf" or "d1_rag.pdf" → day number + readable title. */
const DAY_PREFIX = /^(?:day|d)[-_ ]?0*(\d{1,2})[-_ ]+/i;

function parseNoteFileName(fileName) {
    const base = fileName.replace(/\.pdf$/i, '');
    const match = DAY_PREFIX.exec(base);
    const rest = match ? base.slice(match[0].length) : base;
    const title = rest.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
    return { title: title || base, dayNumber: match ? Number(match[1]) : null };
}

const notesDir = () => path.resolve(config.aiProgram.notesDir);

/** The PDFs placed in assets/ai-program/notes. */
async function list() {
    let names;
    try {
        names = await fs.readdir(notesDir());
    } catch {
        return [];
    }
    const pdfs = names.filter((n) => n.toLowerCase().endsWith('.pdf'));
    const notes = await Promise.all(
        pdfs.map(async (fileName) => ({
            fileName,
            sizeBytes: (await fs.stat(path.join(notesDir(), fileName))).size,
            ...parseNoteFileName(fileName),
        }))
    );
    return notes.sort((a, b) => (a.dayNumber ?? 99) - (b.dayNumber ?? 99) || a.title.localeCompare(b.title));
}

/** Only names that exist in the folder listing are served (no path tricks). */
async function resolveFile(fileName) {
    const notes = await list();
    if (!notes.some((n) => n.fileName === fileName)) throw new AppError('Note not found', 404);
    return path.join(notesDir(), fileName);
}

module.exports = { list, resolveFile, parseNoteFileName };
