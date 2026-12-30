// swift gif.swift out.gif width scene.json : puts the filmed frames in a drawn browser window, with the task above.
import AppKit
import ImageIO

struct Tab: Decodable { let title: String; let container: String; let color: String }
struct Frame: Decodable { let ms: Double; let png: String; let tab: Int; let answer: String? }
struct Scene: Decodable { let task: String; let back: String; let tabs: [Tab]; let frames: [Frame] }
let a = CommandLine.arguments
let scene = try JSONDecoder().decode(Scene.self, from: Data(contentsOf: URL(fileURLWithPath: a[3])))

func color(_ hex: String) -> NSColor {
  let v = Int(hex.dropFirst(), radix: 16)!
  return NSColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
}
let W = 1040.0, H = 740.0, out = Double(a[2])!, k = out / W
let ink = color("#1f1e1c")
func text(_ s: String, _ x: Double, _ y: Double, _ size: Double, _ c: NSColor, _ w: NSFont.Weight = .regular, max: Double = 2000) {
  let p = NSMutableParagraphStyle(); p.lineBreakMode = .byTruncatingTail
  (s as NSString).draw(with: NSRect(x: x, y: y, width: max, height: size * 1.4), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
    attributes: [.font: NSFont.systemFont(ofSize: size, weight: w), .foregroundColor: c, .paragraphStyle: p])
}
func width(_ s: String, _ size: Double, _ w: NSFont.Weight) -> Double { (s as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: w)]).width }
func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ r: Double, _ c: NSColor) { c.setFill(); NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: r, yRadius: r).fill() }

let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, "com.compuserve.gif" as CFString, scene.frames.count, nil)!
CGImageDestinationSetProperties(dest, ["{GIF}": ["LoopCount": 0]] as CFDictionary)
for f in scene.frames {
  let c = CGContext(data: nil, width: Int(out), height: Int((H * k).rounded()), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  c.interpolationQuality = .high
  c.translateBy(x: 0, y: Double(c.height)); c.scaleBy(x: k, y: -k) // top-left origin
  NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: true)
  color(scene.back).setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
  // The task, then the answer in the same place.
  let line = f.answer ?? scene.task, size = 23.0
  let w = min(width(line, size, .medium), 880) + 52
  box((W - w) / 2, 26, w, 52, 26, f.answer == nil ? .white : ink)
  text(line, (W - w) / 2 + 26, 37, size, f.answer == nil ? ink : .white, .medium, max: w - 40)
  // The window.
  c.saveGState(); c.setShadow(offset: CGSize(width: 0, height: -10 * k), blur: 26 * k, color: NSColor(white: 0, alpha: 0.22).cgColor); box(40, 104, 960, 606, 14, .white); c.restoreGState()
  c.saveGState(); NSBezierPath(roundedRect: NSRect(x: 40, y: 104, width: 960, height: 606), xRadius: 14, yRadius: 14).addClip()
  color("#e4e2dc").setFill(); NSRect(x: 40, y: 104, width: 960, height: 54).fill()
  for (i, dot) in ["#d9786a", "#dcb45c", "#7fb183"].enumerated() { box(58 + Double(i) * 20, 125, 12, 12, 6, color(dot)) }
  var x = 130.0
  for (i, t) in scene.tabs.enumerated() {
    let cw = width(t.container, 15, .semibold) + 20, tw = min(width(t.title, 16, .medium), 170), all = cw + tw + 34
    if i == f.tab { box(x, 111, all, 60, 10, .white) }
    box(x + 10, 122, cw, 24, 12, color(t.color)); text(t.container, x + 20, 124, 15, .white, .semibold)
    text(t.title, x + cw + 20, 123, 16, i == f.tab ? ink : color("#6b6862"), .medium, max: tw + 2)
    x += all + 6
  }
  let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: f.png) as CFURL, nil)!
  let shot = CGImageSourceCreateImageAtIndex(src, 0, nil)!
  c.saveGState(); c.translateBy(x: 40, y: 710); c.scaleBy(x: 1, y: -1); c.draw(shot, in: CGRect(x: 0, y: 0, width: 960, height: 552)); c.restoreGState()
  c.restoreGState()
  CGImageDestinationAddImage(dest, c.makeImage()!, ["{GIF}": ["UnclampedDelayTime": f.ms / 1000]] as CFDictionary)
}
if !CGImageDestinationFinalize(dest) { exit(1) }
