import { ZoomIn, ZoomOut, Maximize2, Download, Image as ImageIcon } from 'lucide-react'
import Button from '../../ui/Button'
import { Select } from '../../ui/FormInputs'
import { downloadSvg, downloadPng } from './drawingExport'

// Version toggle + zoom + downloads shared by the riser and POP views.
export default function DrawingToolbar({ versions, version, onVersion, zoom, onZoom, onFit, svgRef, fileBase, what, children }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {children}
      <div className="w-44">
        <label className="block text-xs font-medium text-gray-600 mb-1">Design version</label>
        <Select value={version} onChange={e => onVersion(e.target.value)}>
          {versions.map(v => <option key={v.key} value={v.key}>{v.label}</option>)}
        </Select>
      </div>
      <div className="flex items-center gap-1 ml-auto">
        <Button variant="secondary" size="sm" title="Zoom out" icon={<ZoomOut size={14} />} onClick={() => onZoom(Math.max(0.3, +(zoom - 0.15).toFixed(2)))} />
        <span className="text-xs text-gray-500 w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="secondary" size="sm" title="Zoom in" icon={<ZoomIn size={14} />} onClick={() => onZoom(Math.min(3, +(zoom + 0.15).toFixed(2)))} />
        <Button variant="secondary" size="sm" title="Fit to panel" icon={<Maximize2 size={14} />} onClick={onFit}>Fit</Button>
        <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={() => downloadSvg(svgRef.current, fileBase, what)}>Download SVG</Button>
        <Button variant="secondary" size="sm" icon={<ImageIcon size={14} />} onClick={() => downloadPng(svgRef.current, fileBase, what)}>Download PNG</Button>
      </div>
    </div>
  )
}
