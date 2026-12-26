import Carbon

let filter = [kTISPropertyInputSourceID as String: "com.apple.keylayout.Colemak"] as CFDictionary
let sources = TISCreateInputSourceList(filter, true).takeRetainedValue() as! [TISInputSource]
guard let colemak = sources.first else { fatalError("Colemak is not installed") }
TISEnableInputSource(colemak)
let status = TISSelectInputSource(colemak)
print("Selected Colemak:", status == noErr)
