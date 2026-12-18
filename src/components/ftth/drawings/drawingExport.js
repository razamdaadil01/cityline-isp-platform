// SVG / PNG download without any library: the SVG is serialised, and for PNG drawn onto a canvas.
import { logAudit } from '../../../data/auditLogStore'
import { getCurrentUser } from '../../../data/sessionStore'

function serialise(svg) {
  const clone = svg.cloneNode(true)
  const vb = svg.viewBox.baseVal
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', vb.width)
  clone.setAttribute('height', vb.height)
  clone.removeAttribute('style')
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`, width: vb.width, height: vb.height }
}

function save(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const audit = (what, fmt) => logAudit({ module: 'FTTH', action: 'Export', user: getCurrentUser()?.name ?? 'System', details: `Downloaded ${what} as ${fmt}` })

export function downloadSvg(svg, filename, what = 'FTTH drawing') {
  if (!svg) return
  const { xml } = serialise(svg)
  save(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), filename.endsWith('.svg') ? filename : `${filename}.svg`)
  audit(what, 'SVG')
}

export function downloadPng(svg, filename, what = 'FTTH drawing', scale = 2) {
  if (!svg) return Promise.resolve()
  const { xml, width, height } = serialise(svg)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      canvas.toBlob(blob => {
        if (blob) { save(blob, filename.endsWith('.png') ? filename : `${filename}.png`); audit(what, 'PNG') }
        resolve()
      }, 'image/png')
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve() }
    img.src = url
  })
}
