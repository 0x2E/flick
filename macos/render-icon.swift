import AppKit
import CoreGraphics
import Foundation

// Renders the Scheme A minimalist ceramic Flick brand mark at 1024x1024 PNG
// (matches src/components/Icons.tsx, src/assets/tray.svg, and scripts/serve-preview.mjs).
guard CommandLine.arguments.count == 2 else {
    fputs("Usage: swift render-icon.swift <out.png>\n", stderr)
    exit(2)
}

let outPath = CommandLine.arguments[1]
let size = 1024
let colorSpace = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(
    data: nil,
    width: size,
    height: size,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    fputs("Failed to create CGContext\n", stderr)
    exit(1)
}

ctx.setAllowsAntialiasing(true)
ctx.setShouldAntialias(true)
ctx.interpolationQuality = .high

// Flip into top-left coordinates; keep standard macOS ~10% icon inset inside 1024x1024 canvas.
ctx.translateBy(x: 0, y: CGFloat(size))
ctx.scaleBy(x: 1, y: -1)

let margin: CGFloat = 100
let boxSize = CGFloat(size) - margin * 2

func cgColor(_ hex: UInt32, alpha: CGFloat = 1.0) -> CGColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return CGColor(colorSpace: colorSpace, components: [r, g, b, alpha])!
}

func roundedPolygon(_ pts: [CGPoint], radius r: CGFloat) -> CGPath {
    let path = CGMutablePath()
    let n = pts.count
    for i in 0..<n {
        let p0 = pts[(i - 1 + n) % n]
        let p1 = pts[i]
        let p2 = pts[(i + 1) % n]
        let v1 = CGPoint(x: p0.x - p1.x, y: p0.y - p1.y)
        let v2 = CGPoint(x: p2.x - p1.x, y: p2.y - p1.y)
        let l1 = hypot(v1.x, v1.y)
        let l2 = hypot(v2.x, v2.y)
        let a = CGPoint(x: p1.x + (v1.x / l1) * r, y: p1.y + (v1.y / l1) * r)
        let b = CGPoint(x: p1.x + (v2.x / l2) * r, y: p1.y + (v2.y / l2) * r)
        if i == 0 {
            path.move(to: a)
        } else {
            path.addLine(to: a)
        }
        path.addQuadCurve(to: b, control: p1)
    }
    path.closeSubpath()
    return path
}

ctx.translateBy(x: margin, y: margin)

let outerCorner = boxSize * 0.225
let outerRect = CGRect(x: 0, y: 0, width: boxSize, height: boxSize)
let outerPath = CGPath(roundedRect: outerRect, cornerWidth: outerCorner, cornerHeight: outerCorner, transform: nil)

// 1. Soft macOS icon drop shadow cast by the porcelain squircle.
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -20), blur: 36, color: cgColor(0x0D111A, alpha: 0.20))
ctx.addPath(outerPath)
ctx.setFillColor(cgColor(0xF2F4F8))
ctx.fillPath()
ctx.restoreGState()

// 2. Outer porcelain bevel rim.
ctx.saveGState()
ctx.addPath(outerPath)
ctx.clip()
let rimColors = [cgColor(0xFFFFFF), cgColor(0xECEEF3), cgColor(0xD2D6DF)] as CFArray
let rimLocs: [CGFloat] = [0.0, 0.55, 1.0]
if let rimGrad = CGGradient(colorsSpace: colorSpace, colors: rimColors, locations: rimLocs) {
    ctx.drawLinearGradient(
        rimGrad,
        start: CGPoint(x: 0, y: 0),
        end: CGPoint(x: 0, y: boxSize),
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
}
ctx.restoreGState()

// 3. Inner luminous ceramic face.
let bevel: CGFloat = 22
let innerRect = outerRect.insetBy(dx: bevel, dy: bevel)
let innerCorner = outerCorner - bevel * 0.85
let innerPath = CGPath(roundedRect: innerRect, cornerWidth: innerCorner, cornerHeight: innerCorner, transform: nil)

ctx.saveGState()
ctx.addPath(innerPath)
ctx.clip()
let faceColors = [cgColor(0xFFFFFF), cgColor(0xF6F7FA), cgColor(0xE8EAF1)] as CFArray
let faceLocs: [CGFloat] = [0.0, 0.50, 1.0]
if let faceGrad = CGGradient(colorsSpace: colorSpace, colors: faceColors, locations: faceLocs) {
    ctx.drawLinearGradient(
        faceGrad,
        start: CGPoint(x: boxSize * 0.2, y: 0),
        end: CGPoint(x: boxSize * 0.8, y: boxSize),
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
}
ctx.restoreGState()

// Subtle inner top specular hairline.
ctx.saveGState()
ctx.addPath(innerPath)
ctx.setStrokeColor(cgColor(0xFFFFFF, alpha: 0.72))
ctx.setLineWidth(2.5)
ctx.strokePath()
ctx.restoreGState()

// 4. Two sheared dark-titanium bars forming the abstract Flick "F" (24x24 grid).
let scale = boxSize / 24.0
let bar1 = roundedPolygon(
    [
        CGPoint(x: 6.20 * scale, y: 9.30 * scale),
        CGPoint(x: 18.90 * scale, y: 5.24 * scale),
        CGPoint(x: 17.80 * scale, y: 8.89 * scale),
        CGPoint(x: 5.10 * scale, y: 12.95 * scale),
    ],
    radius: 0.85 * scale
)
let bar2 = roundedPolygon(
    [
        CGPoint(x: 6.20 * scale, y: 15.05 * scale),
        CGPoint(x: 15.10 * scale, y: 12.20 * scale),
        CGPoint(x: 14.00 * scale, y: 15.85 * scale),
        CGPoint(x: 5.10 * scale, y: 18.70 * scale),
    ],
    radius: 0.85 * scale
)

let barColors = [cgColor(0x3E434F), cgColor(0x272B34), cgColor(0x191B22)] as CFArray
let barLocs: [CGFloat] = [0.0, 0.48, 1.0]
let barGrad = CGGradient(colorsSpace: colorSpace, colors: barColors, locations: barLocs)

for bar in [bar1, bar2] {
    // Grounded soft shadow on ceramic surface.
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -14), blur: 24, color: cgColor(0x0F121A, alpha: 0.24))
    ctx.addPath(bar)
    ctx.setFillColor(cgColor(0x1F222A))
    ctx.fillPath()
    ctx.restoreGState()

    // Anodized dark titanium gradient fill.
    ctx.saveGState()
    ctx.addPath(bar)
    ctx.clip()
    if let barGrad {
        ctx.drawLinearGradient(
            barGrad,
            start: CGPoint(x: 5.0 * scale, y: 5.0 * scale),
            end: CGPoint(x: 18.5 * scale, y: 19.0 * scale),
            options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
        )
    }
    ctx.restoreGState()

    // Crisp hairline edge highlight.
    ctx.saveGState()
    ctx.addPath(bar)
    ctx.setStrokeColor(cgColor(0xFFFFFF, alpha: 0.14))
    ctx.setLineWidth(3.0)
    ctx.strokePath()
    ctx.restoreGState()
}

guard let cgImage = ctx.makeImage() else {
    fputs("Failed to make CGImage\n", stderr)
    exit(1)
}
let rep = NSBitmapImageRep(cgImage: cgImage)
guard let png = rep.representation(using: .png, properties: [:]) else {
    fputs("Failed to encode PNG\n", stderr)
    exit(1)
}
do {
    try png.write(to: URL(fileURLWithPath: outPath))
} catch {
    fputs("Failed to write \(outPath): \(error)\n", stderr)
    exit(1)
}
