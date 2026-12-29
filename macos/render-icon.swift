import AppKit
import CoreGraphics
import Foundation

// Renders the minimalist Flick brand mark at 1024x1024 PNG (matches src/components/Icons.tsx).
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

// Flip into top-left coordinates (24x24 viewBox) with macOS standard ~10% icon inset.
ctx.translateBy(x: 0, y: CGFloat(size))
ctx.scaleBy(x: 1, y: -1)

let margin: CGFloat = 100
let boxSize = CGFloat(size) - margin * 2
ctx.translateBy(x: margin, y: margin)

func cgColor(_ hex: UInt32, alpha: CGFloat = 1.0) -> CGColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return CGColor(colorSpace: colorSpace, components: [r, g, b, alpha])!
}

// Rounded-square graphite backdrop with subtle depth gradient.
let corner = boxSize * 0.225
let bgRect = CGRect(x: 0, y: 0, width: boxSize, height: boxSize)
let bgPath = CGPath(roundedRect: bgRect, cornerWidth: corner, cornerHeight: corner, transform: nil)
ctx.saveGState()
ctx.addPath(bgPath)
ctx.clip()

let bgColors = [cgColor(0x2A2D36), cgColor(0x181A20), cgColor(0x0E0F13)] as CFArray
let bgLocs: [CGFloat] = [0.0, 0.55, 1.0]
if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: bgLocs) {
    ctx.drawLinearGradient(
        grad,
        start: CGPoint(x: 0, y: 0),
        end: CGPoint(x: boxSize, y: boxSize),
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
}

// Crisp Apple-blue lightning mark matching PATHS.flick (24x24 grid).
let scale = boxSize / 24.0
ctx.scaleBy(x: scale, y: scale)

let bolt = CGMutablePath()
bolt.move(to: CGPoint(x: 13.5, y: 3.0))
bolt.addLine(to: CGPoint(x: 5.8, y: 13.0))
bolt.addLine(to: CGPoint(x: 11.1, y: 13.0))
bolt.addLine(to: CGPoint(x: 9.9, y: 21.0))
bolt.addLine(to: CGPoint(x: 18.2, y: 10.8))
bolt.addLine(to: CGPoint(x: 12.9, y: 10.8))
bolt.closeSubpath()

ctx.addPath(bolt)
ctx.setFillColor(cgColor(0x0A84FF))
ctx.fillPath()
ctx.restoreGState()

// Subtle hairline rim highlight.
ctx.addPath(bgPath)
ctx.setStrokeColor(cgColor(0xFFFFFF, alpha: 0.14))
ctx.setLineWidth(4.0)
ctx.strokePath()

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
