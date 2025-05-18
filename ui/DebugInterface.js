export class DebugInterface {
    constructor(game) {
        this.game = game;
        this.visible = false;
        this.container = null;
        this.terrainControls = {};
        this.chunkDebugInfo = {};
        
        // Create the debug interface
        this.createInterface();
    }
    
    createInterface() {
        // Create container
        this.container = document.createElement('div');
        this.container.id = 'debug-interface';
        this.container.style.display = 'none';
        document.body.appendChild(this.container);
        
        // Create header
        const header = document.createElement('div');
        header.className = 'debug-header';
        header.innerHTML = `
            <h3>Terrain Debug Controls</h3>
            <button id="debug-close">×</button>
        `;
        this.container.appendChild(header);
        
        // Add close button handler
        document.getElementById('debug-close').addEventListener('click', () => {
            this.toggle();
        });
        
        // Create terrain controls section
        this.createTerrainControls();
        
        // Create chunk debug section
        this.createChunkDebugSection();
        
        // Create heightmap viewer section
        this.createHeightmapViewer();
        
        // Add toggle button to the UI
        const toggleButton = document.createElement('button');
        toggleButton.id = 'debug-toggle';
        toggleButton.textContent = 'Debug';
        toggleButton.addEventListener('click', () => {
            this.toggle();
        });
        document.body.appendChild(toggleButton);
    }
    
    createTerrainControls() {
        const section = document.createElement('div');
        section.className = 'debug-section';
        section.innerHTML = `
            <h4>Terrain Generation</h4>
            <div class="control-row">
                <label for="use-ai-heightmaps">Use AI Heightmaps:</label>
                <input type="checkbox" id="use-ai-heightmaps" checked>
            </div>
            <div class="control-row">
                <label for="terrain-max-height">Max Height:</label>
                <input type="range" id="terrain-max-height" min="10" max="100" value="50">
                <span id="terrain-max-height-value">50</span>
            </div>
            <div class="control-row">
                <label for="show-chunk-borders">Show Chunk Borders:</label>
                <input type="checkbox" id="show-chunk-borders">
            </div>
            <div class="control-row">
                <label for="heightmap-size">Heightmap Size:</label>
                <select id="heightmap-size">
                    <option value="64">64×64</option>
                    <option value="128" selected>128×128</option>
                    <option value="256">256×256</option>
                </select>
            </div>
            <button id="regenerate-current-chunk">Regenerate Current Chunk</button>
        `;
        
        this.container.appendChild(section);
        
        // Add event listeners for controls
        document.getElementById('use-ai-heightmaps').addEventListener('change', (e) => {
            this.game.terrainManager.useAIHeightmaps = e.target.checked;
        });
        
        document.getElementById('terrain-max-height').addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            document.getElementById('terrain-max-height-value').textContent = value;
            this.game.terrainManager.terrainMaxHeight = value;
        });
        
        document.getElementById('show-chunk-borders').addEventListener('change', (e) => {
            this.game.chunkManager.setDebugMode(e.target.checked);
        });
        
        document.getElementById('heightmap-size').addEventListener('change', (e) => {
            this.game.terrainManager.heightmapSize = parseInt(e.target.value);
        });
        
        document.getElementById('regenerate-current-chunk').addEventListener('click', () => {
            this.regenerateCurrentChunk();
        });
    }
    
    createChunkDebugSection() {
        const section = document.createElement('div');
        section.className = 'debug-section';
        section.innerHTML = `
            <h4>Chunk Information</h4>
            <div id="chunk-debug-info">
                <div>Current Chunk: <span id="current-chunk">0,0</span></div>
                <div>Loaded Chunks: <span id="loaded-chunks-count">0</span></div>
                <div>Biome: <span id="current-biome">Unknown</span></div>
                <div>Features: <span id="current-features">None</span></div>
                <div>Height: <span id="current-height">0</span></div>
            </div>
        `;
        
        this.container.appendChild(section);
        
        // Store references to elements we'll update
        this.chunkDebugInfo = {
            currentChunk: document.getElementById('current-chunk'),
            loadedChunksCount: document.getElementById('loaded-chunks-count'),
            currentBiome: document.getElementById('current-biome'),
            currentFeatures: document.getElementById('current-features'),
            currentHeight: document.getElementById('current-height')
        };
    }
    
    createHeightmapViewer() {
        const section = document.createElement('div');
        section.className = 'debug-section';
        section.innerHTML = `
            <h4>Heightmap Viewer</h4>
            <div class="heightmap-container">
                <canvas id="heightmap-canvas" width="200" height="200"></canvas>
                <div id="heightmap-info">No heightmap data</div>
            </div>
        `;
        
        this.container.appendChild(section);
        
        // Initialize the canvas
        this.heightmapCanvas = document.getElementById('heightmap-canvas');
        this.heightmapContext = this.heightmapCanvas.getContext('2d');
        this.heightmapInfo = document.getElementById('heightmap-info');
    }
    
    toggle() {
        this.visible = !this.visible;
        this.container.style.display = this.visible ? 'block' : 'none';
    }
    
    update() {
        if (!this.visible) return;
        
        // Update chunk information
        this.updateChunkInfo();
        
        // Update heightmap viewer
        this.updateHeightmapViewer();
    }
    
    updateChunkInfo() {
        if (!this.game.horseController || !this.game.chunkManager) return;
        
        const position = this.game.horseController.position;
        const { chunkX, chunkZ } = this.game.chunkManager.getPositionChunkIndices(position);
        
        // Update chunk coordinates
        this.chunkDebugInfo.currentChunk.textContent = `${chunkX},${chunkZ}`;
        
        // Update loaded chunks count
        this.chunkDebugInfo.loadedChunksCount.textContent = this.game.chunkManager.loadedChunks.size;
        
        // Get current chunk data
        const chunkKey = this.game.chunkManager.getChunkKeyFromIndices(chunkX, chunkZ);
        const chunkData = this.game.chunkManager.loadedChunks.get(chunkKey);
        
        if (chunkData && chunkData.heightmapData) {
            // Update biome
            this.chunkDebugInfo.currentBiome.textContent = chunkData.heightmapData.biome || 'Unknown';
            
            // Update features
            const features = chunkData.heightmapData.features || [];
            this.chunkDebugInfo.currentFeatures.textContent = features.length > 0 ? features.join(', ') : 'None';
            
            // Update current height
            const height = this.game.chunkManager.getTerrainHeightAt(position.x, position.z);
            this.chunkDebugInfo.currentHeight.textContent = height.toFixed(2);
        } else {
            this.chunkDebugInfo.currentBiome.textContent = 'Unknown';
            this.chunkDebugInfo.currentFeatures.textContent = 'None';
            this.chunkDebugInfo.currentHeight.textContent = '0';
        }
    }
    
    updateHeightmapViewer() {
        if (!this.game.horseController || !this.game.chunkManager) return;
        
        const position = this.game.horseController.position;
        const { chunkX, chunkZ } = this.game.chunkManager.getPositionChunkIndices(position);
        
        // Get current chunk data
        const chunkKey = this.game.chunkManager.getChunkKeyFromIndices(chunkX, chunkZ);
        const chunkData = this.game.chunkManager.loadedChunks.get(chunkKey);
        
        if (chunkData && chunkData.heightmapData) {
            // Check if we have image data
            if (chunkData.heightmapData.data) {
                // Display the heightmap image
                const imageData = chunkData.heightmapData;
                
                // Create a temporary canvas to resize the image
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = imageData.width;
                tempCanvas.height = imageData.height;
                const tempContext = tempCanvas.getContext('2d');
                
                // Put the image data into the temporary canvas
                tempContext.putImageData(imageData, 0, 0);
                
                // Clear the viewer canvas
                this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
                
                // Draw the image on the viewer canvas, resizing it
                this.heightmapContext.drawImage(tempCanvas, 0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
                
                // Update info
                this.heightmapInfo.textContent = `Heightmap: ${imageData.width}×${imageData.height}`;
                
            } else if (chunkData.heightmapData.heightValues) {
                // Visualize height values
                const heightValues = chunkData.heightmapData.heightValues;
                const gridSize = Math.sqrt(heightValues.length);
                
                // Create a grayscale image from the height values
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = gridSize;
                tempCanvas.height = gridSize;
                const tempContext = tempCanvas.getContext('2d');
                
                const imageData = tempContext.createImageData(gridSize, gridSize);
                
                for (let z = 0; z < gridSize; z++) {
                    for (let x = 0; x < gridSize; x++) {
                        const idx = (z * gridSize + x);
                        const pixelIdx = idx * 4;
                        
                        // Convert height to grayscale (0-255)
                        const grayscale = Math.floor(heightValues[idx] * 255);
                        
                        imageData.data[pixelIdx] = grayscale;
                        imageData.data[pixelIdx + 1] = grayscale;
                        imageData.data[pixelIdx + 2] = grayscale;
                        imageData.data[pixelIdx + 3] = 255; // Alpha
                    }
                }
                
                tempContext.putImageData(imageData, 0, 0);
                
                // Clear the viewer canvas
                this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
                
                // Draw the image on the viewer canvas, resizing it
                this.heightmapContext.drawImage(tempCanvas, 0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
                
                // Update info
                this.heightmapInfo.textContent = `Heightmap: ${gridSize}×${gridSize} (computed)`;
            } else {
                this.heightmapInfo.textContent = 'No heightmap data';
                this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
            }
        } else {
            this.heightmapInfo.textContent = 'No heightmap data';
            this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
        }
    }
    
    async regenerateCurrentChunk() {
        if (!this.game.horseController || !this.game.chunkManager) return;
        
        // Get current chunk
        const position = this.game.horseController.position;
        const { chunkX, chunkZ } = this.game.chunkManager.getPositionChunkIndices(position);
        const chunkKey = this.game.chunkManager.getChunkKeyFromIndices(chunkX, chunkZ);
        
        // Remove the chunk from cache and loaded chunks
        if (this.game.chunkManager.loadedChunks.has(chunkKey)) {
            const chunkData = this.game.chunkManager.loadedChunks.get(chunkKey);
            
            // Remove the mesh from the scene
            this.game.scene.remove(chunkData.mesh);
            
            // Dispose of geometry
            chunkData.mesh.geometry.dispose();
            
            // Remove from loaded chunks
            this.game.chunkManager.loadedChunks.delete(chunkKey);
        }
        
        // Remove from cache
        if (this.game.chunkManager.terrainDataCache.has(chunkKey)) {
            this.game.chunkManager.terrainDataCache.delete(chunkKey);
        }
        if (this.game.terrainManager.heightmapCache.has(chunkKey)) {
            this.game.terrainManager.heightmapCache.delete(chunkKey);
        }
        if (this.game.terrainManager.terrainAnalysisCache.has(chunkKey)) {
            this.game.terrainManager.terrainAnalysisCache.delete(chunkKey);
        }
        
        // Regenerate the chunk
        await this.game.chunkManager.loadChunk(chunkX, chunkZ);
    }
}