import { Resvg } from '@resvg/resvg-js'
import sharp from 'sharp'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile, readFile, rm } from 'node:fs/promises'
import { dir, artPath, check, salt, fail } from './db.js'
export async function upload(input) {
  const name = salt(),
    path = dir + '/' + name
  try {
    if (input.subarray(0, 5).toString() === '%PDF-') {
      await writeFile(path + '.pdf', input)
      const { stdout } = await promisify(execFile)('pdfinfo', [path + '.pdf'], { timeout: 5000 })
      check(/^Pages:\s+1\s*$/m.test(stdout), 'Use a single-page PDF.')
      await promisify(execFile)(
        'pdftocairo',
        ['-f', '1', '-l', '1', '-singlefile', '-scale-to', '5000', '-png', path + '.pdf', path],
        { timeout: 10000 }
      )
      input = await readFile(path + '.png')
    } else if (input.subarray(0, 1024).toString().includes('<svg')) {
      const svg = input.toString()
      check(
        input.length < 2000000 &&
          !/<!DOCTYPE|<!ENTITY|script|foreignObject|href\s*=\s*["'](?!#)|@import|url\(\s*[^#]/i.test(svg),
        'Use a self-contained SVG.'
      )
      const probe = new Resvg(svg, { font: { loadSystemFonts: false } })
      check(
        probe.width > 0 &&
          probe.height > 0 &&
          probe.height / probe.width < 100 &&
          probe.width / probe.height < 100,
        'Invalid SVG.'
      )
      input = new Resvg(svg, {
        fitTo: { mode: probe.width > probe.height ? 'width' : 'height', value: 4200 },
      })
        .render()
        .asPng()
    }
    const img = sharp(input, { limitInputPixels: 40000000 })
    check(['png', 'jpeg', 'webp'].includes((await img.metadata()).format), 'Invalid file type.')
    const info = await img.rotate().flatten({ background: 'white' }).png().toFile(artPath(name))
    return { art: name, iw: info.width, ih: info.height }
  } catch (e) {
    if (e.status) throw e
    fail('Use a valid PNG, JPG, WebP, SVG or single-page PDF up to 12 MB.')
  } finally {
    await rm(path + '.pdf', { force: true })
  }
}
