import JSZip from 'jszip'

export interface ManifestBinEntry {
  filename: string
  size: number
  type: string
  offset?: string
}

export interface ManifestFile {
  files?: ManifestBinEntry[]
}

/**
 * Pick the single .bin a user flashes from a firmware package.
 *
 * Priority: the merged flash image (ESP32 — bootloader + partitions + app
 * in one file, flashed at 0x00000), then the app binary (ESP8266's only
 * .bin, or the ESP32 app at 0x10000), then the largest .bin by manifest
 * size. Without a manifest it falls back to a name hint ('merged'), then
 * the first .bin. Returns null when the package holds no .bin at all.
 *
 * Matching is basename-aware: manifest filenames are bare names while zip
 * entries may carry a folder prefix.
 */
export function pickPrimaryBin(
  fileNames: string[],
  manifest?: ManifestFile,
): string | null {
  const bins = fileNames.filter((n) => n.toLowerCase().endsWith('.bin'))
  if (bins.length === 0) return null

  const base = (n: string) => n.split('/').pop() ?? n
  if (manifest?.files) {
    const typeByBase = new Map(manifest.files.map((f) => [base(f.filename), f.type]))
    for (const type of ['merged_image', 'app_binary']) {
      const hit = bins.find((n) => typeByBase.get(base(n)) === type)
      if (hit) return hit
    }
    const sized = manifest.files.filter((f) => bins.some((n) => base(n) === base(f.filename)))
    if (sized.length > 0) {
      return bins.find((n) => base(n) === base(sized.reduce((a, b) => (b.size > a.size ? b : a)).filename)) ?? null
    }
  }
  return bins.find((n) => base(n).toLowerCase().includes('merged')) ?? bins[0] ?? null
}

export interface ExtractedBin {
  filename: string
  blob: Blob
}

/**
 * Extract the primary .bin from a downloaded build artifact.
 *
 * The artifact is a nested zip: the GitHub artifact archive wraps the
 * firmware package (`firmware-<buildId>.zip`), which holds the .bin files,
 * manifest.json and flash instructions. Both layers are unpacked here, so
 * the user gets the raw .bin ready to flash — no unzipping twice by hand.
 */
export async function extractPrimaryBin(artifactBuffer: ArrayBuffer): Promise<ExtractedBin> {
  let outer: JSZip
  try {
    outer = await JSZip.loadAsync(artifactBuffer)
  } catch {
    throw new Error('The downloaded file is not a valid firmware package.')
  }
  const innerName = Object.keys(outer.files).find(
    (n) => n.toLowerCase().endsWith('.zip') && !outer.files[n].dir,
  )
  if (!innerName || !outer.file(innerName)) {
    throw new Error('No firmware package (.zip) found inside the downloaded artifact.')
  }
  const innerBuffer = await outer.file(innerName)!.async('arraybuffer')
  let inner: JSZip
  try {
    inner = await JSZip.loadAsync(innerBuffer)
  } catch {
    throw new Error('The firmware package inside the artifact is damaged.')
  }
  const names = Object.keys(inner.files).filter((n) => !inner.files[n].dir)

  let manifest: ManifestFile | undefined
  const manifestFile = inner.file('manifest.json')
  if (manifestFile) {
    try {
      manifest = JSON.parse(await manifestFile.async('text')) as ManifestFile
    } catch {
      manifest = undefined
    }
  }

  const picked = pickPrimaryBin(names, manifest)
  if (!picked || !inner.file(picked)) {
    throw new Error('No .bin firmware file found in the package.')
  }
  const blob = await inner.file(picked)!.async('blob')
  return { filename: picked.split('/').pop() ?? picked, blob }
}
