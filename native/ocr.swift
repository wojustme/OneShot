import Foundation
import Vision

// Receive the selection over stdin so that OCR never needs a screen capture permission or temporary file.
let bytes = FileHandle.standardInput.readDataToEndOfFile()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
request.usesLanguageCorrection = true
do {
    try VNImageRequestHandler(data: bytes).perform([request])
    for observation in request.results ?? [] {
        if let line = observation.topCandidates(1).first { print(line.string) }
    }
} catch {
    FileHandle.standardError.write(Data(error.localizedDescription.utf8))
    exit(1)
}
