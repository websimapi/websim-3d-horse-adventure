import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class TerrainTestUI {
    constructor(terrainManager) {
        this.terrainManager = terrainManager;
        this.container = null;
        this.scene = new THREE.Scene();
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.isActive = false;
        this.currentTestChunk = { x: 0, z: 0 };
        this.testChunkMesh = null;

        // UI elements
        this.heightmapImage = null;
        this.heightmapCanvas = null;
        this.heightmapContext = null;
        this.analysisOutput = null;

        // Test parameters
        this.testParams = {
            biome: 'plains',
            neighborBiomes: {
                north: 'plains',
                south: 'plains',
                east: 'plains',
                west: 'plains'
            },
            features: [],
            noiseScale: 100,
            useAI: true
        };
    }

    initialize() {
        // Create the UI container
        this.container = document.createElement('div');
        this.container.id = 'terrain-test-ui';
        this.container.style.display = 'none';
        document.body.appendChild(this.container);

        // Create UI layout
        this.container.innerHTML = `
            <div class="test-ui-header">
                <h3>Terrain Generation Test</h3>
                <button id="close-test-ui">u00d7</button>
            </div>

            <div class="test-ui-columns">
                <div class="test-ui-column">
                    <div class="test-ui-section">
                        <h4>Parameters</h4>
                        <div class="test-ui-control">
                            <label for="test-biome">Primary Biome:</label>
                            <select id="test-biome">
                                <option value="ocean">Ocean</option>
                                <option value="beach">Beach</option>
                                <option value="plains" selected>Plains</option>
                                <option value="forest">Forest</option>
                                <option value="hills">Hills</option>
                                <option value="mountains">Mountains</option>
                                <option value="snow">Snow</option>
                            </select>
                        </div>

                        <div class="test-ui-control">
                            <label>Neighbor Biomes:</label>
                            <div class="neighbor-biomes">
                                <div>
                                    <select id="north-biome">
                                        <option value="same">Same as primary</option>
                                        <option value="ocean">Ocean</option>
                                        <option value="beach">Beach</option>
                                        <option value="plains">Plains</option>
                                        <option value="forest">Forest</option>
                                        <option value="hills">Hills</option>
                                        <option value="mountains">Mountains</option>
                                        <option value="snow">Snow</option>
                                    </select>
                                    <label for="north-biome">North</label>
                                </div>
                                <div>
                                    <select id="west-biome">
                                        <option value="same">Same as primary</option>
                                        <option value="ocean">Ocean</option>
                                        <option value="beach">Beach</option>
                                        <option value="plains">Plains</option>
                                        <option value="forest">Forest</option>
                                        <option value="hills">Hills</option>
                                        <option value="mountains">Mountains</option>
                                        <option value="snow">Snow</option>
                                    </select>
                                    <label for="west-biome">West</label>
                                </div>
                                <div>
                                    <select id="east-biome">
                                        <option value="same">Same as primary</option>
                                        <option value="ocean">Ocean</option>
                                        <option value="beach">Beach</option>
                                        <option value="plains">Plains</option>
                                        <option value="forest">Forest</option>
                                        <option value="hills">Hills</option>
                                        <option value="mountains">Mountains</option>
                                        <option value="snow">Snow</option>
                                    </select>
                                    <label for="east-biome">East</label>
                                </div>
                                <div>
                                    <select id="south-biome">
                                        <option value="same">Same as primary</option>
                                        <option value="ocean">Ocean</option>
                                        <option value="beach">Beach</option>
                                        <option value="plains">Plains</option>
                                        <option value="forest">Forest</option>
                                        <option value="hills">Hills</option>
                                        <option value="mountains">Mountains</option>
                                        <option value="snow">Snow</option>
                                    </select>
                                    <label for="south-biome">South</label>
                                </div>
                            </div>
                        </div>

                        <div class="test-ui-control">
                            <label for="test-noise-scale">Noise Scale:</label>
                            <input type="range" id="test-noise-scale" min="50" max="200" value="100">
                            <span id="noise-scale-value">100</span>
                        </div>

                        <div class="test-ui-control">
                            <label for="test-use-ai">Use AI Generation:</label>
                            <input type="checkbox" id="test-use-ai" checked>
                        </div>

                        <div class="test-ui-control">
                            <label>Feature Tags:</label>
                            <div class="feature-tags">
                                <label><input type="checkbox" class="feature-tag" value="mountain"> Mountains</label>
                                <label><input type="checkbox" class="feature-tag" value="hill"> Hills</label>
                                <label><input type="checkbox" class="feature-tag" value="valley"> Valleys</label>
                                <label><input type="checkbox" class="feature-tag" value="river"> Rivers</label>
                                <label><input type="checkbox" class="feature-tag" value="lake"> Lakes</label>
                                <label><input type="checkbox" class="feature-tag" value="plateau"> Plateaus</label>
                                <label><input type="checkbox" class="feature-tag" value="cliff"> Cliffs</label>
                            </div>
                        </div>

                        <button id="generate-test-chunk">Generate Terrain</button>
                    </div>

                    <div class="test-ui-section">
                        <h4>Terrain Analysis</h4>
                        <div id="test-analysis" class="analysis-output">No terrain analyzed yet.</div>
                    </div>
                </div>

                <div class="test-ui-column">
                    <div class="test-ui-section">
                        <h4>Heightmap Viewer</h4>
                        <div class="heightmap-viewer">
                            <canvas id="test-heightmap-canvas" width="256" height="256"></canvas>
                        </div>
                    </div>

                    <div class="test-ui-section">
                        <h4>3D Preview</h4>
                        <div id="test-3d-viewer" class="preview-3d"></div>
                    </div>
                </div>
            </div>
        `;

        // Add close button handler
        document.getElementById('close-test-ui').addEventListener('click', () => {
            this.hide();
        });

        // Set up parameter event listeners
        this.setupEventListeners();

        // Set up the 3D preview
        this.setup3DPreview();

        // Set up heightmap canvas
        this.heightmapCanvas = document.getElementById('test-heightmap-canvas');
        this.heightmapContext = this.heightmapCanvas.getContext('2d');

        // Store reference to analysis output
        this.analysisOutput = document.getElementById('test-analysis');

        // Add toggle button to main UI
        const toggleButton = document.createElement('button');
        toggleButton.id = 'terrain-test-toggle';
        toggleButton.textContent = 'Terrain Test';
        toggleButton.addEventListener('click', () => {
            this.toggle();
        });
        document.body.appendChild(toggleButton);
    }

    setupEventListeners() {
        // Biome selection
        document.getElementById('test-biome').addEventListener('change', (e) => {
            this.testParams.biome = e.target.value;
        });

        // Neighbor biomes
        document.getElementById('north-biome').addEventListener('change', (e) => {
            this.testParams.neighborBiomes.north = e.target.value === 'same' ? this.testParams.biome : e.target.value;
        });
        document.getElementById('south-biome').addEventListener('change', (e) => {
            this.testParams.neighborBiomes.south = e.target.value === 'same' ? this.testParams.biome : e.target.value;
        });
        document.getElementById('east-biome').addEventListener('change', (e) => {
            this.testParams.neighborBiomes.east = e.target.value === 'same' ? this.testParams.biome : e.target.value;
        });
        document.getElementById('west-biome').addEventListener('change', (e) => {
            this.testParams.neighborBiomes.west = e.target.value === 'same' ? this.testParams.biome : e.target.value;
        });

        // Noise scale
        document.getElementById('test-noise-scale').addEventListener('input', (e) => {
            this.testParams.noiseScale = parseInt(e.target.value);
            document.getElementById('noise-scale-value').textContent = this.testParams.noiseScale;
        });

        // Use AI generation
        document.getElementById('test-use-ai').addEventListener('change', (e) => {
            this.testParams.useAI = e.target.checked;
        });

        // Feature tags
        const featureTags = document.querySelectorAll('.feature-tag');
        featureTags.forEach(tag => {
            tag.addEventListener('change', () => {
                this.updateFeatureTags();
            });
        });

        // Generate button
        document.getElementById('generate-test-chunk').addEventListener('click', () => {
            this.generateTestChunk();
        });
    }

    updateFeatureTags() {
        const selectedFeatures = [];
        const featureTags = document.querySelectorAll('.feature-tag:checked');
        featureTags.forEach(tag => {
            selectedFeatures.push(tag.value);
        });
        this.testParams.features = selectedFeatures;
    }

    setup3DPreview() {
        // Create a small 3D preview of the terrain
        const container = document.getElementById('test-3d-viewer');

        // Set up renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.shadowMap.enabled = true;
        container.appendChild(this.renderer.domElement);

        // Set up camera
        this.camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
        this.camera.position.set(50, 50, 50);
        this.camera.lookAt(new THREE.Vector3(0, 0, 0));

        // Set up orbit controls
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.screenSpacePanning = false;
        this.controls.maxPolarAngle = Math.PI / 2.2;

        // Add lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(ambientLight);

        const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
        directionalLight.position.set(50, 100, 50);
        directionalLight.castShadow = true;
        this.scene.add(directionalLight);

        // Add a grid for reference
        const gridHelper = new THREE.GridHelper(100, 10);
        this.scene.add(gridHelper);

        // Start animation loop
        this.animate();
    }

    animate() {
        if (!this.isActive) {
            requestAnimationFrame(this.animate.bind(this));
            return;
        }

        requestAnimationFrame(this.animate.bind(this));

        // Update controls
        this.controls.update();

        // Render the scene
        this.renderer.render(this.scene, this.camera);
    }

    async generateTestChunk() {
        try {
            // Update the UI to show processing
            document.getElementById('generate-test-chunk').textContent = 'Generating...';
            document.getElementById('generate-test-chunk').disabled = true;
            document.getElementById('test-analysis').textContent = 'Generating terrain...';

            // Clear previous preview if any
            if (this.testChunkMesh) {
                this.scene.remove(this.testChunkMesh);
                this.testChunkMesh.geometry.dispose();
                this.testChunkMesh = null;
            }

            // Clear canvas
            this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);

            // Save original terrain manager settings
            const originalUseAI = this.terrainManager.useAIHeightmaps;
            const originalScale = this.terrainManager.terrainScale;

            // Apply test settings
            this.terrainManager.useAIHeightmaps = this.testParams.useAI;
            this.terrainManager.terrainScale = this.testParams.noiseScale;

            // Create mock neighboring chunks with the selected biomes
            const neighboringChunks = this.createMockNeighbors();

            // Display message about the process
            document.getElementById('test-analysis').textContent = 
                `Generating heightmap for ${this.testParams.biome} biome\n` + 
                `Using AI: ${this.testParams.useAI}\n` + 
                `Features: ${this.testParams.features.join(', ') || 'None'}\n\n` +
                'Requesting heightmap from AI...';

            // Generate heightmap data
            let heightmapData;
            if (Object.keys(neighboringChunks).length > 0) {
                // Generate with neighbor awareness
                heightmapData = await this.terrainManager.generateHeightmapWithNeighbors(
                    this.currentTestChunk.x,
                    this.currentTestChunk.z,
                    neighboringChunks
                );
            } else {
                // Generate standalone heightmap
                heightmapData = await this.terrainManager.generateHeightmapWithLLM(
                    this.currentTestChunk.x,
                    this.currentTestChunk.z
                );
            }

            // Update UI with progress
            document.getElementById('test-analysis').textContent += '\nHeightmap generated, processing...';

            // Restore original settings
            this.terrainManager.useAIHeightmaps = originalUseAI;
            this.terrainManager.terrainScale = originalScale;

            // Update UI with progress
            document.getElementById('test-analysis').textContent += '\nProcessing complete. Displaying results...';

            // Display the heightmap
            this.displayHeightmap(heightmapData);

            // Display analysis
            this.displayAnalysis(heightmapData);

            // Update 3D preview
            this.update3DPreview(heightmapData);

            // Reset button
            document.getElementById('generate-test-chunk').textContent = 'Generate Terrain';
            document.getElementById('generate-test-chunk').disabled = false;

        } catch (error) {
            console.error("Error generating test chunk:", error);
            document.getElementById('test-analysis').textContent = "Error generating terrain: " + error.message;
            document.getElementById('generate-test-chunk').textContent = 'Generate Terrain';
            document.getElementById('generate-test-chunk').disabled = false;
        }
    }

    createMockNeighbors() {
        // Create mock neighboring chunks based on the UI selections
        const neighbors = {};
        
        // Get neighbor biome selections
        const directions = ['north', 'south', 'east', 'west'];
        
        for (const direction of directions) {
            const biomeSelect = document.getElementById(`${direction}-biome`);
            if (!biomeSelect) continue;
            
            let biomeName = biomeSelect.value;
            
            // If "same as primary" is selected, use the primary biome
            if (biomeName === 'same') {
                biomeName = this.testParams.biome;
            }
            
            // Create a mock heightmap data with the selected biome
            neighbors[direction] = {
                chunkX: direction === 'east' ? this.currentTestChunk.x + 1 : 
                        direction === 'west' ? this.currentTestChunk.x - 1 : 
                        this.currentTestChunk.x,
                chunkZ: direction === 'south' ? this.currentTestChunk.z + 1 : 
                        direction === 'north' ? this.currentTestChunk.z - 1 : 
                        this.currentTestChunk.z,
                heightmapData: {
                    biome: biomeName,
                    features: [],  // No specific features for mock neighbors
                    heightValues: null  // No actual height data for mock neighbors
                }
            };
        }
        
        return neighbors;
    }

    displayHeightmap(heightmapData) {
        // Display the heightmap on the canvas
        if (!heightmapData) {
            this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
            return;
        }
        
        // Check if we have image data
        if (heightmapData.data) {
            // Create a temporary canvas to resize the image if needed
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = heightmapData.width;
            tempCanvas.height = heightmapData.height;
            const tempContext = tempCanvas.getContext('2d');
            
            // Create ImageData object and put it on the temporary canvas
            const imageData = new ImageData(
                heightmapData.data, 
                heightmapData.width, 
                heightmapData.height
            );
            tempContext.putImageData(imageData, 0, 0);
            
            // Clear the main canvas
            this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
            
            // Draw the image on the main canvas, resizing if necessary
            this.heightmapContext.drawImage(
                tempCanvas, 
                0, 0, tempCanvas.width, tempCanvas.height,
                0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height
            );
        } else if (heightmapData.heightValues) {
            // Visualize height values as grayscale
            const gridSize = Math.sqrt(heightmapData.heightValues.length);
            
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
                    const grayscale = Math.floor(heightmapData.heightValues[idx] * 255);
                    
                    imageData.data[pixelIdx] = grayscale;
                    imageData.data[pixelIdx + 1] = grayscale;
                    imageData.data[pixelIdx + 2] = grayscale;
                    imageData.data[pixelIdx + 3] = 255; // Alpha
                }
            }
            
            tempContext.putImageData(imageData, 0, 0);
            
            // Clear the viewer canvas
            this.heightmapContext.clearRect(0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height);
            
            // Draw the image on the viewer canvas, resizing if necessary
            this.heightmapContext.drawImage(
                tempCanvas, 
                0, 0, tempCanvas.width, tempCanvas.height,
                0, 0, this.heightmapCanvas.width, this.heightmapCanvas.height
            );
        }
    }

    displayAnalysis(heightmapData) {
        if (!heightmapData) {
            this.analysisOutput.textContent = "No terrain data generated.";
            return;
        }

        let analysisText = "";

        // Add biome information
        analysisText += `Biome: ${heightmapData.biome || 'Unknown'}\n`;

        // Add features
        if (heightmapData.features && heightmapData.features.length > 0) {
            analysisText += `Features: ${heightmapData.features.join(', ')}\n`;
        } else {
            analysisText += "Features: None\n";
        }

        // Add traversability information
        if (heightmapData.traversability) {
            analysisText += `Traversability: ${heightmapData.traversability}\n`;
        }

        // Add statistical information if available
        if (heightmapData.stats) {
            analysisText += "\nStatistics:\n";
            if (heightmapData.stats.average !== undefined) 
                analysisText += `Average Height: ${heightmapData.stats.average.toFixed(2)}\n`;
            if (heightmapData.stats.min !== undefined && heightmapData.stats.max !== undefined) 
                analysisText += `Height Range: ${heightmapData.stats.min.toFixed(2)} - ${heightmapData.stats.max.toFixed(2)}\n`;
            if (heightmapData.stats.variance !== undefined) 
                analysisText += `Variance: ${heightmapData.stats.variance.toFixed(4)}\n`;
            if (heightmapData.stats.flatness !== undefined) 
                analysisText += `Flatness: ${(heightmapData.stats.flatness * 100).toFixed(1)}%\n`;
            if (heightmapData.stats.averageSlope !== undefined) 
                analysisText += `Average Slope: ${heightmapData.stats.averageSlope.toFixed(3)}\n`;
        }

        // Add neighbor context if available
        if (heightmapData.neighborContext) {
            analysisText += "\nNeighbor Context:\n";
            if (heightmapData.neighborContext.dominantBiome) {
                analysisText += `Dominant Neighbor Biome: ${heightmapData.neighborContext.dominantBiome}\n`;
            } else {
                analysisText += `No dominant neighbor biome\n`;
            }

            if (heightmapData.neighborContext.commonFeatures && heightmapData.neighborContext.commonFeatures.length > 0) {
                analysisText += `Common Neighbor Features: ${heightmapData.neighborContext.commonFeatures.join(', ')}\n`;
            }
        }

        // Add LLM analysis if available
        if (heightmapData.analysisText) {
            analysisText += "\nAI Analysis:\n" + heightmapData.analysisText;
        }

        this.analysisOutput.textContent = analysisText;
    }

    update3DPreview(heightmapData) {
        // Remove existing terrain mesh if any
        if (this.testChunkMesh) {
            this.scene.remove(this.testChunkMesh);
            this.testChunkMesh.geometry.dispose();
            this.testChunkMesh = null;
        }

        if (!heightmapData) return;

        // Create a new terrain mesh with more detail
        const geometry = new THREE.PlaneGeometry(
            64, // width
            64, // height
            63, // widthSegments
            63  // heightSegments
        );

        // Rotate to make it horizontal
        geometry.rotateX(-Math.PI / 2);

        // Apply heights from heightmap data
        const positions = geometry.attributes.position.array;

        if (heightmapData.heightValues) {
            const heightValues = heightmapData.heightValues;
            const gridSize = Math.sqrt(heightValues.length);

            for (let i = 0; i < positions.length; i += 3) {
                const x = Math.floor((i / 3) % 64);
                const z = Math.floor((i / 3) / 64);

                // Map to heightmap coordinates
                const hx = Math.floor((x / 63) * (gridSize - 1));
                const hz = Math.floor((z / 63) * (gridSize - 1));

                // Get height from heightmap
                const idx = hz * gridSize + hx;
                const height = heightValues[idx] * 30; // Scale height for better visualization

                // Apply height
                positions[i + 1] = height;
            }
        } else if (heightmapData.data) {
            const data = heightmapData.data;
            const width = heightmapData.width;

            for (let i = 0; i < positions.length; i += 3) {
                const x = Math.floor((i / 3) % 64);
                const z = Math.floor((i / 3) / 64);

                // Map to heightmap coordinates
                const hx = Math.floor((x / 63) * (width - 1));
                const hz = Math.floor((z / 63) * (width - 1));

                // Get height from heightmap image data
                const idx = (hz * width + hx) * 4;
                const height = (data[idx] / 255) * 30; // Scale height for better visualization

                // Apply height
                positions[i + 1] = height;
            }
        }

        // Update geometry
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();

        // Create a colorful material based on height
        const material = new THREE.MeshStandardMaterial({
            vertexColors: true
        });

        // Add vertex colors based on height and biome
        const colors = new Float32Array(positions.length);
        for (let i = 0; i < positions.length; i += 3) {
            const normalizedHeight = positions[i + 1] / 30; // 30 is the max height we set

            // Get color based on height and biome
            let r, g, b;

            if (heightmapData.biome === 'ocean') {
                if (normalizedHeight < 0.1) {
                    r = 0.0; g = 0.1; b = 0.5; // Deep water
                } else if (normalizedHeight < 0.2) {
                    r = 0.0; g = 0.3; b = 0.7; // Shallow water
                } else {
                    r = 0.8; g = 0.7; b = 0.4; // Sand
                }
            } else if (heightmapData.biome === 'beach') {
                if (normalizedHeight < 0.1) {
                    r = 0.0; g = 0.3; b = 0.7; // Shallow water
                } else if (normalizedHeight < 0.4) {
                    r = 0.8; g = 0.7; b = 0.4; // Sand
                } else {
                    r = 0.7; g = 0.7; b = 0.5; // Light sand/soil
                }
            } else if (heightmapData.biome === 'plains') {
                if (normalizedHeight < 0.2) {
                    r = 0.3; g = 0.5; b = 0.2; // Dark grass
                } else if (normalizedHeight < 0.6) {
                    r = 0.4; g = 0.6; b = 0.3; // Medium grass
                } else {
                    r = 0.6; g = 0.7; b = 0.4; // Light grass/dry grass
                }
            } else if (heightmapData.biome === 'forest') {
                if (normalizedHeight < 0.3) {
                    r = 0.2; g = 0.4; b = 0.2; // Dark forest
                } else if (normalizedHeight < 0.7) {
                    r = 0.3; g = 0.5; b = 0.3; // Medium forest
                } else {
                    r = 0.4; g = 0.6; b = 0.3; // Light forest/clearing
                }
            } else if (heightmapData.biome === 'hills') {
                if (normalizedHeight < 0.3) {
                    r = 0.4; g = 0.5; b = 0.3; // Grassy hills
                } else if (normalizedHeight < 0.7) {
                    r = 0.5; g = 0.5; b = 0.4; // Rocky hills
                } else {
                    r = 0.6; g = 0.6; b = 0.5; // High hills/bare rock
                }
            } else if (heightmapData.biome === 'mountains') {
                if (normalizedHeight < 0.3) {
                    r = 0.4; g = 0.4; b = 0.3; // Mountain base
                } else if (normalizedHeight < 0.7) {
                    r = 0.5; g = 0.5; b = 0.5; // Rocky mountain
                } else {
                    r = 0.8; g = 0.8; b = 0.8; // Snow-capped peaks
                }
            } else if (heightmapData.biome === 'snow') {
                if (normalizedHeight < 0.2) {
                    r = 0.7; g = 0.7; b = 0.8; // Light snow
                } else if (normalizedHeight < 0.6) {
                    r = 0.8; g = 0.8; b = 0.9; // Medium snow
                } else {
                    r = 0.9; g = 0.9; b = 1.0; // Deep snow
                }
            } else {
                // Default color ramp (green to brown to white)
                if (normalizedHeight < 0.3) {
                    r = 0.2; g = 0.6; b = 0.1; // Green for low areas
                } else if (normalizedHeight < 0.7) {
                    r = 0.5; g = 0.4; b = 0.3; // Brown for mid areas
                } else {
                    r = 0.8; g = 0.8; b = 0.8; // White/gray for high areas
                }
            }

            // Set the vertex color
            colors[i] = r;
            colors[i + 1] = g;
            colors[i + 2] = b;
        }

        // Add color attribute to geometry
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        // Create the mesh
        this.testChunkMesh = new THREE.Mesh(geometry, material);
        this.testChunkMesh.receiveShadow = true;
        this.scene.add(this.testChunkMesh);

        // Add a wireframe overlay for better visualization
        const wireframe = new THREE.LineSegments(
            new THREE.WireframeGeometry(geometry),
            new THREE.LineBasicMaterial({
                color: 0x222222,
                transparent: true,
                opacity: 0.15
            })
        );
        this.testChunkMesh.add(wireframe);

        // Reset the camera view
        this.camera.position.set(50, 50, 50);
        this.camera.lookAt(new THREE.Vector3(0, 0, 0));
        this.controls.update();
    }

    show() {
        this.container.style.display = 'block';
        this.isActive = true;

        // Resize the 3D viewer
        this.resizePreview();
    }

    hide() {
        this.container.style.display = 'none';
        this.isActive = false;
    }

    toggle() {
        if (this.isActive) {
            this.hide();
        } else {
            this.show();
        }
    }

    resizePreview() {
        const container = document.getElementById('test-3d-viewer');
        if (!container || !this.renderer || !this.camera) return;

        // Resize renderer
        this.renderer.setSize(container.clientWidth, container.clientHeight);

        // Update camera aspect ratio
        this.camera.aspect = container.clientWidth / container.clientHeight;
        this.camera.updateProjectionMatrix();
    }
}