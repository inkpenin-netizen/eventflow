import 'regenerator-runtime/runtime.js';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';
import qrcode from '../public/assets/vendor/qrcode-generator.mjs';
import { latinFontBase64, tamilFontBase64 } from './email-pass-fonts.js';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const PAGE_WIDTH = 480;
const PAGE_HEIGHT = 690;
const MARGIN = 42;
const WIDTH = PAGE_WIDTH - MARGIN * 2;
const INK = rgb(0.06, 0.16, 0.12);
const MUTED = rgb(0.26, 0.34, 0.29);
const PAPER = rgb(1, 1, 1);

export function passDates(event) {
  const starts = event.startsOn ? dateFormat.format(new Date(event.startsOn)) : '';
  const ends = event.endsOn && event.endsOn !== event.startsOn
    ? dateFormat.format(new Date(event.endsOn))
    : '';
  return [starts, ends].filter(Boolean).join(' – ');
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function accent(value) {
  if (!/^#[a-f0-9]{6}$/i.test(value)) return rgb(0.08, 0.33, 0.23);
  return rgb(...value.slice(1).match(/../g).map((component) => parseInt(component, 16) / 255));
}

function fontRuns(value, fonts) {
  const runs = [];
  for (const { segment } of graphemes.segment(value)) {
    const codePoints = Array.from(segment, (character) => character.codePointAt(0));
    const font = fonts.find(({ characters }) => codePoints.every((point) => characters.has(point)));
    if (!font) return null;
    const last = runs.at(-1);
    if (last?.font === font.font) last.text += segment;
    else runs.push({ font: font.font, text: segment });
  }
  return runs;
}

function widthOf(runs, size) {
  return runs.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0);
}

function splitText(text, size, width, fonts) {
  const lines = [];
  let line = '';
  for (const { segment } of graphemes.segment(text)) {
    const candidate = line + segment;
    if (line && widthOf(fontRuns(candidate, fonts), size) > width) {
      const space = line.lastIndexOf(' ');
      if (space > 0) {
        lines.push(line.slice(0, space));
        line = line.slice(space + 1) + segment;
      } else {
        lines.push(line);
        line = segment.trimStart();
      }
      continue;
    }
    line = candidate;
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

function drawLines(page, fonts, value, {
  y, size = 13, maximum = 2, color = INK, fallback = 'See the confirmation email for this detail.',
}) {
  const clean = String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!clean) return y;
  const text = fontRuns(clean, fonts) ? clean : fallback;
  const lines = splitText(text, size, WIDTH, fonts);
  if (lines.length > maximum) {
    lines.length = maximum;
    lines[maximum - 1] = 'Full details are in the confirmation email.';
  }
  for (const line of lines) {
    let x = MARGIN;
    for (const { font, text: run } of fontRuns(line, fonts)) {
      page.drawText(run, { x, y, size, color, font });
      x += font.widthOfTextAtSize(run, size);
    }
    y -= size * 1.35;
  }
  return y;
}

function drawPassCode(page, token) {
  const code = qrcode(0, 'M');
  code.addData(token, 'Byte');
  code.make();
  const count = code.getModuleCount();
  const border = 4;
  const box = 206;
  const step = box / (count + border * 2);
  const x = (PAGE_WIDTH - box) / 2;
  const bottom = 79;
  page.drawRectangle({ x, y: bottom, width: box, height: box, color: PAPER });
  for (let row = 0; row < count; row += 1) {
    let start = 0;
    while (start < count) {
      if (!code.isDark(row, start)) {
        start += 1;
        continue;
      }
      let end = start + 1;
      while (end < count && code.isDark(row, end)) end += 1;
      page.drawRectangle({
        x: x + (start + border) * step,
        y: bottom + (count + border - row - 1) * step,
        width: (end - start) * step,
        height: step,
        color: rgb(0, 0, 0),
      });
      start = end;
    }
  }
}

export async function createPassAttachment(registration, event) {
  const document = await PDFDocument.create({ updateMetadata: false });
  document.registerFontkit(fontkit);
  document.setTitle(`${event.name} visitor pass`);
  document.setCreator('EventFlow');
  document.setCreationDate(new Date(registration.created_at));
  const latin = await document.embedFont(fromBase64(latinFontBase64), { subset: true });
  const tamil = await document.embedFont(fromBase64(tamilFontBase64), { subset: true });
  const fonts = [latin, tamil].map((font) => ({ font, characters: new Set(font.getCharacterSet()) }));
  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 9, width: PAGE_WIDTH, height: 9, color: accent(event.color) });
  drawLines(page, fonts, 'VISITOR PASS', { y: 640, size: 12, color: MUTED });
  let y = drawLines(page, fonts, event.name, {
    y: 598, size: 24, fallback: 'See the confirmation email for the event name.',
  });
  y = drawLines(page, fonts, registration.name, {
    y: y - 14, size: 19, maximum: 3, fallback: 'See the confirmation email for your full name.',
  });
  y = drawLines(page, fonts, `Visitor ID  ${registration.id}`, { y: y - 8, size: 13, color: MUTED });
  y = drawLines(page, fonts, passDates(event), { y: y - 15, size: 13 });
  drawLines(page, fonts, [event.venue, event.address].filter((value, index, all) =>
    value && (index === 0 ? !all[1]?.startsWith(value) : true)).join(' · '), {
    y: y - 4, size: 12, maximum: 3,
  });

  drawPassCode(page, registration.token);
  const caption = 'Show this QR code at the registration desk.';
  const captionSize = 12;
  page.drawText(caption, {
    x: (PAGE_WIDTH - latin.widthOfTextAtSize(caption, captionSize)) / 2,
    y: 53, size: captionSize, color: MUTED, font: latin,
  });

  return {
    filename: `${registration.id}-visitor-pass.pdf`,
    content: await document.saveAsBase64({ useObjectStreams: false }),
  };
}
