export class UIManager {
    constructor() {
        // UI elements
        this.speedBar = document.getElementById('speed-bar');
        this.biomeName = document.getElementById('biome-name');
        this.terrainHeight = document.getElementById('terrain-height');
        this.terrainFeatures = null; // Will be created in initialize
        this.traversability = null; // Will be created in initialize
        
        // Initialize UI elements
        this.initializeUI();
        
        // Initialize values
        this.updateSpeedBar(0);
        this.updateBiome('Plains');
        this.updateHeight(0);
        this.updateFeatures([]);
        this.updateTraversability('moderate');
    }
    
    initializeUI() {
        // Create additional UI elements for terrain features and traversability
        const terrainInfo = document.getElementById('terrain-info');
        
        // Add features element if it doesn't exist
        if (!document.getElementById('terrain-features')) {
            const featuresElement = document.createElement('p');
            featuresElement.innerHTML = 'Features: <span id="terrain-features">None</span>';
            terrainInfo.appendChild(featuresElement);
            this.terrainFeatures = document.getElementById('terrain-features');
        }
        
        // Add traversability element if it doesn't exist
        if (!document.getElementById('terrain-traversability')) {
            const traversabilityElement = document.createElement('p');
            traversabilityElement.innerHTML = 'Traversability: <span id="terrain-traversability">Moderate</span>';
            terrainInfo.appendChild(traversabilityElement);
            this.traversability = document.getElementById('terrain-traversability');
        }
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
            // Capitalize first letter
            const displayName = biomeName.charAt(0).toUpperCase() + biomeName.slice(1);
            this.biomeName.textContent = displayName;
            
            // Add color indicator based on biome
            let color = '#567d46'; // Default green
            
            switch(biomeName.toLowerCase()) {
                case 'ocean': color = '#0077be'; break;
                case 'beach': color = '#c2b280'; break;
                case 'plains': color = '#567d46'; break;
                case 'forest': color = '#228b22'; break;
                case 'hills': color = '#8b4513'; break;
                case 'mountains': color = '#808080'; break;
                case 'snow': color = '#fffafa'; break;
            }
            
            this.biomeName.style.color = color;
            this.biomeName.style.textShadow = '1px 1px 1px rgba(0,0,0,0.5)';
        }
    }
    
    updateHeight(height) {
        if (this.terrainHeight) {
            this.terrainHeight.textContent = Math.round(height);
        }
    }
    
    updateFeatures(features) {
        if (this.terrainFeatures) {
            if (features && features.length > 0) {
                // Format the features with proper capitalization
                const formattedFeatures = features.map(feature => {
                    return feature.charAt(0).toUpperCase() + feature.slice(1);
                }).join(', ');
                
                this.terrainFeatures.textContent = formattedFeatures;
            } else {
                this.terrainFeatures.textContent = 'None';
            }
        }
    }
    
    updateTraversability(traversability) {
        if (this.traversability) {
            // Capitalize and add color based on difficulty
            const displayTraversability = traversability.charAt(0).toUpperCase() + traversability.slice(1);
            this.traversability.textContent = displayTraversability;
            
            // Color code based on traversability
            switch(traversability.toLowerCase()) {
                case 'easy':
                    this.traversability.style.color = '#4CAF50'; // Green
                    break;
                case 'moderate':
                    this.traversability.style.color = '#FFC107'; // Yellow/amber
                    break;
                case 'challenging':
                    this.traversability.style.color = '#FF5252'; // Red
                    break;
                default:
                    this.traversability.style.color = 'white';
            }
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
        
        if (gameState.features) {
            this.updateFeatures(gameState.features);
        }
        
        if (gameState.traversability) {
            this.updateTraversability(gameState.traversability);
        }
    }
}