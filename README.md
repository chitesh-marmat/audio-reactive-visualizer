# Audio-Reactive Music Visualizer

A real-time audio-reactive music visualizer built with Web Audio API and HTML Canvas. Visualizes music through radial pulse animations that react to bass frequencies, overall energy, and detected beats.

## Project Status

**Version 1.0 / MVP**

This project is currently in its foundational form—a working MVP that serves as a "map" for future iterations. The core functionality is complete and stable, providing a solid base for enhancements and feature additions.

## Features

- **Audio File Input** - Upload and play local audio files
- **FFT-Based Audio Analysis** - Real-time frequency analysis using Web Audio API
- **Bass & Energy Extraction** - Weighted bass frequency detection (20-250 Hz) and overall energy calculation
- **Beat Detection** - Energy-based beat detection with cooldown period
- **Radial Audio-Reactive Visuals** - Concentric rings with glow effects that pulse with bass and react to beats
- **Browser Compatibility** - Works in Safari and Chrome (with Safari-specific audio routing optimizations)

## How to Run Locally

A local server is required to run this project due to browser security restrictions with file access.

### Option 1: Python

```bash
# Python 3
python3 -m http.server 8000

# Python 2
python -m SimpleHTTPServer 8000
```

Then open `http://localhost:8000` in your browser.

### Option 2: Node.js

```bash
# Using http-server
npx http-server -p 8000

# Or using serve
npx serve -p 8000
```

Then open `http://localhost:8000` in your browser.

## Tech Stack

- **JavaScript** - Vanilla ES6+ (no frameworks)
- **Web Audio API** - Audio analysis and FFT processing
- **HTML Canvas** - 2D rendering with devicePixelRatio support
- **CSS** - Minimal styling
- **No External Libraries** - Zero dependencies

## Roadmap

Future iterations may include:

- Color themes and customization options
- Visual motion enhancements and effects
- Minimal UI controls (volume, visual intensity)
- Microphone input support
- Spotify/streaming audio integration
- Deployment and hosting

## License

MIT License

