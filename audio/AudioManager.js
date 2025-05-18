export class AudioManager {
    constructor() {
        // Audio elements
        this.sounds = {};
        
        // Sound state
        this.isGallopPlaying = false;
        this.isAmbientPlaying = false;
        
        // Initialize sounds
        this.initialize();
    }
    
    initialize() {
        // Create audio elements
        this.createSound('gallop', 'assets/horse_gallop.wav', true); // Looping gallop sound
        this.createSound('whinny', 'assets/horse_whinny.wav', false); // One-shot whinny
        this.createSound('ambient', 'assets/ambient_nature.wav', true); // Looping ambient sounds
        
        // Start ambient sound immediately
        this.playAmbient();
    }
    
    createSound(id, src, loop = false) {
        // Create an audio element
        const audio = new Audio(src);
        audio.loop = loop;
        
        // Add to sounds collection
        this.sounds[id] = {
            element: audio,
            isPlaying: false,
            volume: id === 'ambient' ? 0.3 : 1.0 // Lower volume for ambient sounds
        };
        
        // Set initial volume
        audio.volume = this.sounds[id].volume;
    }
    
    playSound(id) {
        const sound = this.sounds[id];
        if (!sound) return false;
        
        // If it's a one-shot sound, just play it
        if (!sound.element.loop) {
            sound.element.currentTime = 0;
            sound.element.play();
            return true;
        }
        
        // For looping sounds, only start if not already playing
        if (!sound.isPlaying) {
            sound.element.play();
            sound.isPlaying = true;
        }
        
        return true;
    }
    
    stopSound(id) {
        const sound = this.sounds[id];
        if (!sound || !sound.isPlaying) return false;
        
        sound.element.pause();
        sound.element.currentTime = 0;
        sound.isPlaying = false;
        
        return true;
    }
    
    setVolume(id, volume) {
        const sound = this.sounds[id];
        if (!sound) return false;
        
        sound.volume = Math.max(0, Math.min(1, volume));
        sound.element.volume = sound.volume;
        
        return true;
    }
    
    playGallop() {
        if (!this.isGallopPlaying) {
            this.playSound('gallop');
            this.isGallopPlaying = true;
        }
    }
    
    stopGallop() {
        if (this.isGallopPlaying) {
            this.stopSound('gallop');
            this.isGallopPlaying = false;
        }
    }
    
    playWhinny() {
        this.playSound('whinny');
    }
    
    playAmbient() {
        if (!this.isAmbientPlaying) {
            this.playSound('ambient');
            this.isAmbientPlaying = true;
        }
    }
    
    stopAmbient() {
        if (this.isAmbientPlaying) {
            this.stopSound('ambient');
            this.isAmbientPlaying = false;
        }
    }
    
    update(horseState) {
        // Update sound based on horse state
        if (Math.abs(horseState.speed) > 15) {
            // Horse is galloping
            this.playGallop();
        } else {
            // Horse is not galloping
            this.stopGallop();
        }
        
        // Random chance to play whinny when jumping
        if (horseState.isJumping && Math.random() < 0.2) {
            this.playWhinny();
        }
    }
}