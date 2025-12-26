// Audio Visualizer MVP - Phase 5: MVP Polish & Structure

// ======================
// CONFIGURATION
// ======================

// Debug flag (set to false to disable frequent logs)
const DEBUG = false;

// Visual configuration
const VISUAL_CONFIG = {
    // Radius and scaling
    baseRadius: 50,
    bassScale: 200,
    beatRadiusBoost: 30,
    
    // Beat accent
    beatAccentDecay: 0.92,
    
    // Rings
    numRings: 3,
    ringOffsets: [0, -8, 8],
    ringOpacityMultipliers: [1.0, 0.7, 0.5], // Decreasing opacity for each ring
    ringLineWidth: 2,
    ringColorRgb: [255, 255, 255], // RGB values for ring color (alpha is dynamic)
    
    // Expanding beat rings
    expandingRingLineWidth: 3,
    ringExpansionSpeed: 3,
    ringAlphaDecay: 0.95,
    ringMinAlpha: 0.05,
    ringInitialAlpha: 0.8,
    
    // Opacity
    opacityMin: 0.3,
    opacityMax: 1.0,
    
    // Glow effect
    glowMaxBlur: 30,
    glowColor: 'rgba(255, 255, 255, 0.8)',
    
    // Fade effect
    fadeAlpha: 0.15
};

// ======================
// APP STATE MANAGEMENT
// ======================

const APP_STATE = {
    IDLE: 'idle',      // No file loaded
    LOADED: 'loaded',  // File selected, ready to play
    PLAYING: 'playing', // Audio is playing
    PAUSED: 'paused',   // Audio is paused
    ENDED: 'ended'      // Audio playback completed
};

let appState = APP_STATE.IDLE;
let animationFrameId = null;

// Update UI based on current state
function updateUIFromState() {
    const playBtn = document.getElementById('playPauseBtn');
    
    switch (appState) {
        case APP_STATE.IDLE:
            playBtn.disabled = true;
            playBtn.textContent = 'Play';
            break;
        case APP_STATE.LOADED:
            playBtn.disabled = false;
            playBtn.textContent = 'Play';
            break;
        case APP_STATE.PLAYING:
            playBtn.disabled = false;
            playBtn.textContent = 'Pause';
            break;
        case APP_STATE.PAUSED:
            playBtn.disabled = false;
            playBtn.textContent = 'Play';
            break;
        case APP_STATE.ENDED:
            playBtn.disabled = false;
            playBtn.textContent = 'Play';
            break;
    }
}

// Validate and transition state
function setState(newState) {
    // Validate state transition
    const validTransitions = {
        [APP_STATE.IDLE]: [APP_STATE.LOADED],
        [APP_STATE.LOADED]: [APP_STATE.PLAYING, APP_STATE.IDLE],
        [APP_STATE.PLAYING]: [APP_STATE.PAUSED, APP_STATE.ENDED],
        [APP_STATE.PAUSED]: [APP_STATE.PLAYING, APP_STATE.IDLE],
        [APP_STATE.ENDED]: [APP_STATE.PLAYING, APP_STATE.IDLE]
    };
    
    const allowedStates = validTransitions[appState] || [];
    
    if (!allowedStates.includes(newState)) {
        if (DEBUG) {
            console.warn(`Invalid state transition: ${appState} -> ${newState}`);
        }
        return false;
    }
    
    appState = newState;
    updateUIFromState();
    
    if (DEBUG) {
        console.log(`State transition: ${appState}`);
    }
    
    return true;
}

// ======================
// CANVAS SETUP
// ======================

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

// Set canvas to full screen with devicePixelRatio support
function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    
    // Set display size (CSS pixels)
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    
    // Set actual size in memory (scaled for device pixel ratio for crisp rendering)
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    
    // Reset transform matrix before scaling (prevents compounding)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    
    // Scale context to account for device pixel ratio
    // This ensures 1 CSS pixel = 1 device pixel for sharp rendering
    ctx.scale(dpr, dpr);
    
    // Ensure smooth rendering
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
}

// Initialize canvas on load
resizeCanvas();

// Handle window resize with debouncing for performance
let resizeTimeout = null;
window.addEventListener('resize', () => {
    // Debounce resize events to avoid excessive redraws
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
        resizeCanvas();
    }, 16); // ~60fps throttle
});

// Audio context and analyser
let audioContext = null;
let analyser = null;
let gainNode = null;
let audioSource = null;
let audioBuffer = null;
let isPlaying = false;

// Audio analysis state
let frequencyData = null;
let useFloatData = false;
let smoothedBass = 0;
let smoothedEnergy = 0;
// Energy normalization state (REQUIRED)
let energyPeak = 0;
const ENERGY_DECAY = 0.995;

// Throttle logging (log every 30 frames ≈ 0.5s at 60fps)
let frameCount = 0;
const LOG_INTERVAL = 30;

// Smoothing factors (from plan)
const BASS_SMOOTHING_ALPHA = 0.1; // 0.05-0.15 range
const ENERGY_SMOOTHING_ALPHA = 0.25; // 0.2-0.3 range

// Bass gain (simple scalar multiplier)
const BASS_GAIN = 0.5;

// FFT configuration
const FFT_SIZE = 2048;

// Beat detection state (Phase 3)
const BEAT_THRESHOLD = 1.35; // Multiplier for beat detection (1.3-1.4 range)
const BEAT_COOLDOWN_MS = 200; // Cooldown period in milliseconds
const ENERGY_HISTORY_SIZE = 45; // ~0.75 seconds at 60fps

let energyHistory = [];
let lastBeatTime = 0;
let beatDetected = false;

// Visualization state (Phase 4)
let beatAccent = 0; // Current beat accent intensity (0-1)
let expandingRings = []; // Array of {radius, alpha, speed}

// Initialize audio context
function initAudio() {
    // Create AudioContext (handle browser autoplay policy)
    audioContext = new (window.AudioContext || window.webkitAudioContext)();

    // Create analyser
    analyser = audioContext.createAnalyser();
    analyser.fftSize = FFT_SIZE;

    // Safari-friendly analyser tuning (IMPORTANT)
    analyser.minDecibels = -90;
    analyser.maxDecibels = -10;
    analyser.smoothingTimeConstant = 0.0;

    // Create gain node for stable output
    gainNode = audioContext.createGain();
    gainNode.gain.value = 1.0;

    // Build permanent audio graph
    // analyser → gain → destination
    analyser.connect(gainNode);
    gainNode.connect(audioContext.destination);

    // Check if float frequency data is available
    useFloatData = typeof analyser.getFloatFrequencyData === 'function';

    // Allocate frequency data array
    const bufferLength = analyser.frequencyBinCount;
    if (useFloatData) {
        frequencyData = new Float32Array(bufferLength);
    } else {
        frequencyData = new Uint8Array(bufferLength);
    }

    // Debug: log analyser configuration (Phase 5: only if DEBUG enabled)
    if (DEBUG) {
        console.log('Audio initialized:', {
            sampleRate: audioContext.sampleRate,
            fftSize: analyser.fftSize,
            frequencyBinCount: bufferLength,
            useFloatData: useFloatData,
            minDecibels: analyser.minDecibels,
            maxDecibels: analyser.maxDecibels,
            smoothingTimeConstant: analyser.smoothingTimeConstant
        });
    }
}

// Handle browser autoplay policy - resume context on user interaction
function resumeAudioContext() {
    if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume().then(() => {
            if (DEBUG) console.log('AudioContext resumed');
        }).catch(err => {
            if (DEBUG) console.error('Failed to resume AudioContext:', err);
        });
    }
}

// Load and decode audio file
function loadAudioFile(file) {
    if (!file) return;
    
    // Defensive guard: stop any current playback before loading new file
    if (appState === APP_STATE.PLAYING || appState === APP_STATE.PAUSED) {
        // Force stop and cleanup audio source
        if (audioSource) {
            try {
                // Remove onended handler to prevent state conflicts
                audioSource.onended = null;
                audioSource.stop();
                audioSource.disconnect();
            } catch (e) {
                // Source may already be stopped
                if (DEBUG) console.warn('Error stopping audio source during file load:', e);
            }
            audioSource = null;
        }
        isPlaying = false;
    }
    
    // Reset to IDLE state while loading
    setState(APP_STATE.IDLE);
    resetVisualState();
    
    const reader = new FileReader();
    reader.onload = function(e) {
        const arrayBuffer = e.target.result;
        
        // Decode audio data
        audioContext.decodeAudioData(arrayBuffer)
            .then(buffer => {
                audioBuffer = buffer;
                setState(APP_STATE.LOADED);
                
                if (DEBUG) {
                    console.log('Audio loaded:', {
                        duration: buffer.duration,
                        sampleRate: buffer.sampleRate,
                        channels: buffer.numberOfChannels
                    });
                }
            })
            .catch(err => {
                if (DEBUG) console.error('Error decoding audio:', err);
                setState(APP_STATE.IDLE);
            });
    };
    
    reader.onerror = function() {
        if (DEBUG) console.error('Error reading file');
        setState(APP_STATE.IDLE);
    };
    
    reader.readAsArrayBuffer(file);
}

// Play audio
function playAudio() {
    // Defensive guard: prevent multiple rapid play clicks
    if (appState === APP_STATE.PLAYING) {
        if (DEBUG) console.warn('Already playing, ignoring play request');
        return;
    }
    
    // Validate state: can only play from LOADED, PAUSED, or ENDED
    if (appState !== APP_STATE.LOADED && 
        appState !== APP_STATE.PAUSED && 
        appState !== APP_STATE.ENDED) {
        if (DEBUG) console.warn('Cannot play from state:', appState);
        return;
    }
    
    // Defensive guards
    if (!audioBuffer || !audioContext) {
        if (DEBUG) console.warn('Cannot play: missing audio buffer or context');
        return;
    }
    
    // Defensive guard: prevent duplicate AudioNodes - always cleanup existing source first
    if (audioSource) {
        try {
            // Remove onended handler to prevent state conflicts
            audioSource.onended = null;
            audioSource.stop();
            audioSource.disconnect();
        } catch (e) {
            // Source may already be stopped
            if (DEBUG) console.warn('Error stopping existing audio source:', e);
        }
        audioSource = null;
    }
    
    // Defensive guard: ensure isPlaying flag is false before starting
    isPlaying = false;
    
    // Create new source
    audioSource = audioContext.createBufferSource();
    audioSource.buffer = audioBuffer;
    
    // Connect: source → analyser
    // Note: analyser → gainNode → destination is already connected in initAudio()
    audioSource.connect(analyser);
    
    // Handle audio end event - transition to ENDED state
    audioSource.onended = () => {
        isPlaying = false;
        audioSource = null;
        setState(APP_STATE.ENDED);
        resetVisualState();
        if (DEBUG) console.log('Audio ended');
    };
    
    // Start playback
    try {
        audioSource.start(0);
        isPlaying = true;
        setState(APP_STATE.PLAYING);
        if (DEBUG) console.log('Audio playing');
    } catch (e) {
        if (DEBUG) console.error('Error starting audio:', e);
        isPlaying = false;
        audioSource = null;
        // Revert to previous valid state
        if (appState === APP_STATE.PLAYING) {
            setState(APP_STATE.LOADED);
        }
    }
}

// Pause audio
function pauseAudio() {
    // Defensive guard: prevent pause if not playing
    if (appState !== APP_STATE.PLAYING) {
        if (DEBUG) console.warn('Cannot pause from state:', appState);
        return;
    }
    
    // Defensive guard: ensure we have an audio source to pause
    if (!audioSource) {
        if (DEBUG) console.warn('No audio source to pause');
        isPlaying = false;
        setState(APP_STATE.PAUSED);
        return;
    }
    
    // Stop audio source
    try {
        // Remove onended handler to prevent state conflicts
        audioSource.onended = null;
        audioSource.stop();
        audioSource.disconnect(); // Safari requires explicit disconnect
    } catch (e) {
        // Source may already be stopped
        if (DEBUG) console.warn('Error pausing audio source:', e);
    }
    
    // Cleanup
    audioSource = null;
    isPlaying = false;
    setState(APP_STATE.PAUSED);
    resetVisualState();
    if (DEBUG) console.log('Audio paused');
}

// Reset visual state when audio stops (Phase 5)
function resetVisualState() {
    beatAccent = 0;
    expandingRings = [];
    smoothedBass = 0;
    smoothedEnergy = 0;
    energyHistory = [];
    energyPeak = 0;
    lastBeatTime = 0;
    beatDetected = false;
}

// Extract weighted bass energy (20-250 Hz)
// Returns raw, unnormalized bass envelope
function extractBass(frequencyData, sampleRate) {
    const binCount = frequencyData.length;
    const binWidth = sampleRate / analyser.fftSize;
    
    const bassMinHz = 20;
    const bassMaxHz = 250;
    
    // Find bin range for bass frequencies
    const startBin = Math.floor(bassMinHz / binWidth);
    const endBin = Math.floor(bassMaxHz / binWidth);
    
    let bassEnergy = 0;
    
    // Weighted calculation: lower frequencies (20-80 Hz) contribute more
    for (let i = startBin; i <= endBin && i < binCount; i++) {
        const freqHz = i * binWidth;
        let weight = 1.0;
        
        // Weight lower frequencies more (20-80 Hz get higher weight)
        if (freqHz <= 80) {
            // Linear weighting: 1.0 at 20Hz, decreasing to ~0.5 at 80Hz
            weight = 1.0 - ((freqHz - 20) / 60) * 0.5;
        } else {
            // Upper bass (80-250 Hz) gets lower weight
            weight = 0.5 - ((freqHz - 80) / 170) * 0.3;
        }
        
        // Get frequency value and normalize
        let value = frequencyData[i];
        if (useFloatData) {
            // Safari: frequencyData is in decibels (-100..0)
            value = Math.pow(10, value / 20);
        } else {
            value = value / 255;
        }
        
        value = Math.max(0, Math.min(1, value));
        
        bassEnergy += value * weight;
    }
    
    // Return raw sum (no normalization by bin count)
    return bassEnergy;
}

// Calculate overall energy
function calculateEnergy(frequencyData) {
    let energy = 0;
    const binCount = frequencyData.length;
    
    for (let i = 0; i < binCount; i++) {
        let value = frequencyData[i];
        if (useFloatData) {
            value = Math.pow(10, value / 20);
        } else {
            value = value / 255;
        }
        
        if (value < 0.001) continue;   // ignore noise floor

    value = Math.max(0, Math.min(1, value));
    energy += value * value;       // power-based energy
    }
    
    // Normalize by bin count
    // Track peak energy dynamically
    energyPeak = Math.max(energyPeak * ENERGY_DECAY, energy);

    // Normalize relative to recent peak
    let normalizedEnergy = energyPeak > 0 ? energy / energyPeak : 0;

    // Clamp to [0,1]
    normalizedEnergy = Math.max(0, Math.min(1, normalizedEnergy));

    return normalizedEnergy;
}

// Clamp and normalize value to 0-1 range
function clamp(value, min = 0, max = 1) {
    if (isNaN(value) || !isFinite(value)) return 0;
    return Math.max(min, Math.min(max, value));
}

// Beat detection (Phase 3)
// Returns true when a beat is detected
function detectBeat(currentEnergy) {
    const now = performance.now();
    
    // Add current energy to history
    energyHistory.push(currentEnergy);
    
    // Maintain history size
    if (energyHistory.length > ENERGY_HISTORY_SIZE) {
        energyHistory.shift();
    }
    
    // Need enough history to detect beats
    if (energyHistory.length < ENERGY_HISTORY_SIZE) {
        return false;
    }
    
    // Check cooldown period
    const timeSinceLastBeat = now - lastBeatTime;
    if (timeSinceLastBeat < BEAT_COOLDOWN_MS) {
        return false;
    }
    
    // Compute average energy from history
    let sum = 0;
    for (let i = 0; i < energyHistory.length; i++) {
        sum += energyHistory[i];
    }
    const averageEnergy = sum / energyHistory.length;
    
    // Detect beat: current energy must exceed threshold * average
    if (currentEnergy > BEAT_THRESHOLD * averageEnergy) {
        lastBeatTime = now;
        if (DEBUG) console.log('BEAT');
        return true;
    }
    
    return false;
}

// Analyze audio per frame
function analyzeAudio() {
    if (!analyser || !isPlaying) return;

    // Get frequency data
    if (useFloatData) {
        analyser.getFloatFrequencyData(frequencyData);
    } else {
        analyser.getByteFrequencyData(frequencyData);
    }

    // Raw signal extraction
    const rawBass = extractBass(frequencyData, audioContext.sampleRate);
    const rawEnergy = calculateEnergy(frequencyData);

    /* ======================
       BASS PIPELINE (SIMPLIFIED)
       ====================== */

    // Exponential smoothing
    smoothedBass =
        BASS_SMOOTHING_ALPHA * rawBass +
        (1 - BASS_SMOOTHING_ALPHA) * smoothedBass;

    // Apply scalar gain
    smoothedBass = smoothedBass * BASS_GAIN;

    // Clamp to [0,1]
    smoothedBass = clamp(smoothedBass);

    /* ======================
       ENERGY PIPELINE
       ====================== */

    // Smooth energy
    smoothedEnergy =
        ENERGY_SMOOTHING_ALPHA * rawEnergy +
        (1 - ENERGY_SMOOTHING_ALPHA) * smoothedEnergy;

    // Clamp
    smoothedEnergy = clamp(smoothedEnergy);

    /* ======================
       BEAT DETECTION (Phase 3)
       ====================== */

    // Detect beats using energy-based threshold
    beatDetected = detectBeat(smoothedEnergy);
    
    // Update beat accent and spawn expanding rings (Phase 4)
    if (beatDetected) {
        beatAccent = 1.0; // Trigger beat accent
        // Spawn new expanding ring
        expandingRings.push({
            radius: VISUAL_CONFIG.baseRadius + smoothedBass * VISUAL_CONFIG.bassScale,
            alpha: VISUAL_CONFIG.ringInitialAlpha,
            speed: VISUAL_CONFIG.ringExpansionSpeed
        });
    } else {
        beatAccent *= VISUAL_CONFIG.beatAccentDecay; // Decay naturally
    }
    
    // Update expanding rings
    for (let i = expandingRings.length - 1; i >= 0; i--) {
        expandingRings[i].radius += expandingRings[i].speed;
        expandingRings[i].alpha *= VISUAL_CONFIG.ringAlphaDecay;
        
        // Remove faded rings
        if (expandingRings[i].alpha < VISUAL_CONFIG.ringMinAlpha) {
            expandingRings.splice(i, 1);
        }
    }

    /* ======================
       DEBUG LOGGING (Phase 5: only if DEBUG enabled)
       ====================== */

    if (DEBUG) {
        frameCount++;
        if (frameCount % LOG_INTERVAL === 0) {
            console.log(
                'rawBass:', rawBass.toFixed(3),
                'Bass:', smoothedBass.toFixed(3),
                'Energy:', smoothedEnergy.toFixed(3)
            );
        }
    }
}

// Render loop (Phase 5: prevent multiple loops)
function render() {
    // Get current display dimensions (CSS pixels)
    // Context is already scaled by devicePixelRatio, so use CSS dimensions
    const displayWidth = window.innerWidth;
    const displayHeight = window.innerHeight;
    
    // Clear canvas - use fade when playing, full clear when not
    if (appState === APP_STATE.PLAYING) {
        // Alpha fade clearing for motion trails (from plan)
        ctx.fillStyle = `rgba(0, 0, 0, ${VISUAL_CONFIG.fadeAlpha})`;
        ctx.fillRect(0, 0, displayWidth, displayHeight);
    } else {
        // Full clear when not playing to prevent stuck visuals
        ctx.fillStyle = 'rgba(0, 0, 0, 1)';
        ctx.fillRect(0, 0, displayWidth, displayHeight);
    }
    
    // Phase 2: Analyze audio
    analyzeAudio();
    
    // Phase 4: Render radial pulse visualization
    if (appState === APP_STATE.PLAYING) {
        renderVisualization();
    }
    
    // Continue animation loop
    // Defensive guard: animationFrameId is set here to track the loop
    animationFrameId = requestAnimationFrame(render);
}

// Render radial pulse visualization (Phase 4, Phase 5: uses VISUAL_CONFIG)
function renderVisualization() {
    // Get current display dimensions (CSS pixels)
    // Context is already scaled by devicePixelRatio, so coordinates are in CSS pixels
    const displayWidth = window.innerWidth;
    const displayHeight = window.innerHeight;
    const centerX = displayWidth / 2;
    const centerY = displayHeight / 2;
    
    // Calculate radius: base + bass contribution
    const bassRadius = VISUAL_CONFIG.baseRadius + smoothedBass * VISUAL_CONFIG.bassScale;
    
    // Add beat accent to radius
    const beatRadiusBoost = beatAccent * VISUAL_CONFIG.beatRadiusBoost;
    const totalRadius = bassRadius + beatRadiusBoost;
    
    // Energy controls opacity/brightness
    const opacity = VISUAL_CONFIG.opacityMin + smoothedEnergy * (VISUAL_CONFIG.opacityMax - VISUAL_CONFIG.opacityMin);
    
    // Set up glow effect (scaled by energy)
    const glowIntensity = smoothedEnergy * VISUAL_CONFIG.glowMaxBlur;
    ctx.shadowBlur = glowIntensity;
    ctx.shadowColor = VISUAL_CONFIG.glowColor;
    
    // Draw concentric stroked rings with slight offsets
    const ringOpacities = VISUAL_CONFIG.ringOpacityMultipliers.map(
        multiplier => opacity * multiplier
    );
    
    for (let i = 0; i < VISUAL_CONFIG.numRings; i++) {
        const ringRadius = totalRadius + VISUAL_CONFIG.ringOffsets[i];
        const ringAlpha = ringOpacities[i];
        
        ctx.beginPath();
        ctx.arc(centerX, centerY, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${VISUAL_CONFIG.ringColorRgb[0]}, ${VISUAL_CONFIG.ringColorRgb[1]}, ${VISUAL_CONFIG.ringColorRgb[2]}, ${ringAlpha})`;
        ctx.lineWidth = VISUAL_CONFIG.ringLineWidth;
        ctx.stroke();
    }
    
    // Draw expanding beat rings
    for (let i = 0; i < expandingRings.length; i++) {
        const ring = expandingRings[i];
        ctx.beginPath();
        ctx.arc(centerX, centerY, ring.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${VISUAL_CONFIG.ringColorRgb[0]}, ${VISUAL_CONFIG.ringColorRgb[1]}, ${VISUAL_CONFIG.ringColorRgb[2]}, ${ring.alpha})`;
        ctx.lineWidth = VISUAL_CONFIG.expandingRingLineWidth;
        ctx.stroke();
    }
    
    // Reset shadow for other drawing operations
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
}

// Event listeners
document.getElementById('fileInput').addEventListener('change', (e) => {
    // Defensive guard: ensure file exists
    if (!e.target.files || e.target.files.length === 0) {
        return;
    }
    
    // Defensive guard: file changed while playing - handled in loadAudioFile
    loadAudioFile(e.target.files[0]);
});

document.getElementById('playPauseBtn').addEventListener('click', () => {
    // Defensive guard: prevent action if button is disabled
    const playBtn = document.getElementById('playPauseBtn');
    if (playBtn.disabled) {
        return;
    }
    
    resumeAudioContext(); // Handle autoplay policy
    
    // State-aware play/pause with defensive guards
    if (appState === APP_STATE.PLAYING) {
        pauseAudio();
    } else if (appState === APP_STATE.LOADED || 
               appState === APP_STATE.PAUSED || 
               appState === APP_STATE.ENDED) {
        playAudio();
    }
    // IDLE state: button is disabled, so this shouldn't be reached
    // But guard against it anyway
    else if (appState === APP_STATE.IDLE) {
        if (DEBUG) console.warn('Play button clicked in IDLE state (should be disabled)');
    }
});

// Initialize on page load
initAudio();
updateUIFromState(); // Set initial UI state

// Clear canvas on initial load for clean start
const initialWidth = window.innerWidth;
const initialHeight = window.innerHeight;
ctx.fillStyle = 'rgba(0, 0, 0, 1)';
ctx.fillRect(0, 0, initialWidth, initialHeight);

// Start render loop (Phase 5: single loop)
// Defensive guard: ensure only one render loop is started
if (animationFrameId === null) {
    render(); // render() will set animationFrameId
} else {
    if (DEBUG) console.warn('Render loop already started, skipping initialization');
}
