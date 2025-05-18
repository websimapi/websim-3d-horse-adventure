export class UIManager {
    constructor() {
        // UI elements
        this.speedBar = document.getElementById('speed-bar');
        this.biomeName = document.getElementById('biome-name');
        this.terrainHeight = document.getElementById('terrain-height');
        
        // Initialize values
        this.updateSpeedBar(0);
        this.updateBiome('Plains');
        this.updateHeight(0);
    }
    
    updateSpeedBar(speed) {
        // Convert speed value to percentage (0-100) for display
        const maxSpeed = 20; // Should match the horse's max speed
        const percentage = Math.min(100, Math.abs(speed) / maxSpeed * 100);
        
        // Update the speed bar width
        if (this.speedBar) {
            this.speedBar.style.width = `${percentage}%`;
            
            // Change color based on speed
            if (percentage > 75) {
                this.speedBar.style.backgroundColor = '#FF5252'; // Red for galloping
            } else if (percentage > 40) {
                this.speedBar.style.backgroundColor = '#FFC107'; // Yellow/amber for trotting
            } else {
                this.speedBar.style.backgroundColor = '#4CAF50'; // Green for walking/idle
            }
        }
    }
    
    updateBiome(biomeName) {
        if (this.biomeName) {
            this.biomeName.textContent = biomeName;
        }
    }
    
    updateHeight(height) {
        if (this.terrainHeight) {
            this.terrainHeight.textContent = Math.round(height);
        }
    }
    
    update(gameState) {
        // Update UI based on current game state
        if (gameState.speed !== undefined) {
            this.updateSpeedBar(gameState.speed);
        }
        
        if (gameState.biome) {
            this.updateBiome(gameState.biome);
        }
        
        if (gameState.height !== undefined) {
            this.updateHeight(gameState.height);
        }
    }
}