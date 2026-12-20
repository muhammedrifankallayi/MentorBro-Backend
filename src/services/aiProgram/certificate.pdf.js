const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { PROGRAM_NAME, PROGRAM_TAGLINE } = require('./constants');

const NAVY = rgb(0.043, 0.122, 0.227);
const GOLD = rgb(0.961, 0.647, 0.141);
const WHITE = rgb(1, 1, 1);
const MUTED = rgb(0.75, 0.78, 0.86);

/** Standard PDF fonts only cover Latin-1; strip what they can't draw. */
const latin = (s) => s.normalize('NFKD').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();

const fmt = (d) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** A4 landscape certificate in the Mentor Bro navy + gold. Returns PDF bytes. */
async function renderCertificatePdf({ studentName, batchTitle, startDate, endDate, certificateNo, issuedAt }) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(`Certificate ${certificateNo}`);
    const page = pdf.addPage([842, 595]);
    const { width, height } = page.getSize();
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);

    const center = (text, y, size, font = regular, color = WHITE) => {
        const w = font.widthOfTextAtSize(text, size);
        page.drawText(text, { x: (width - w) / 2, y, size, font, color });
    };

    page.drawRectangle({ x: 0, y: 0, width, height, color: NAVY });
    page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: GOLD, borderWidth: 3 });

    center('MENTOR BRO', 500, 22, bold, GOLD);
    center('CERTIFICATE OF COMPLETION', 450, 30, bold);
    center('This certifies that', 400, 14, regular, MUTED);
    center(latin(studentName) || 'Student', 350, 36, bold, GOLD);
    center(`has successfully completed the ${PROGRAM_NAME}`, 305, 16);
    center(PROGRAM_TAGLINE, 280, 13, regular, MUTED);
    center(`${latin(batchTitle)}  |  ${fmt(startDate)} - ${fmt(endDate)}`, 250, 12, regular, MUTED);

    page.drawText(`Certificate No: ${certificateNo}`, { x: 60, y: 70, size: 11, font: regular, color: MUTED });
    const issued = `Issued on ${fmt(issuedAt)}`;
    page.drawText(issued, { x: width - 60 - regular.widthOfTextAtSize(issued, 11), y: 70, size: 11, font: regular, color: MUTED });

    return Buffer.from(await pdf.save());
}

module.exports = { renderCertificatePdf };
