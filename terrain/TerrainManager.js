import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';

export class TerrainManager {
    constructor(scene) {
        this.scene = scene;
        this.noise2D = createNoise2D();

        // Terrain generation parameters
        this.terrainSize = 64; // Size of each terrain chunk
        this.terrainResolution = 64; // Resolution of the terrain mesh
        this.terrainMaxHeight = 50; // Maximum height of the terrain
        this.terrainScale = 100; // Scale of the noise

        // Cache for terrain geometries and materials
        this.terrainGeometry = this.createTerrainGeometry();
        this.terrainMaterial = new THREE.MeshStandardMaterial({
            vertexColors: true,
            flatShading: false,
            wireframe: false
        });

        // Heightmap cache to avoid regenerating the same heightmaps
        this.heightmapCache = new Map();
        
        // Cache for terrain analysis data
        this.terrainAnalysisCache = new Map();

        // Biome definitions for different terrain types
        this.biomes = [
            { name: 'ocean', heightRange: [0, 0.1], color: new THREE.Color(0x0077be), transitionBiomes: ['beach'] },
            { name: 'beach', heightRange: [0.1, 0.15], color: new THREE.Color(0xc2b280), transitionBiomes: ['ocean', 'plains'] },
            { name: 'plains', heightRange: [0.15, 0.3], color: new THREE.Color(0x567d46), transitionBiomes: ['beach', 'forest', 'hills'] },
            { name: 'forest', heightRange: [0.3, 0.5], color: new THREE.Color(0x228b22), transitionBiomes: ['plains', 'hills'] },
            { name: 'hills', heightRange: [0.5, 0.7], color: new THREE.Color(0x8b4513), transitionBiomes: ['plains', 'forest', 'mountains'] },
            { name: 'mountains', heightRange: [0.7, 0.85], color: new THREE.Color(0x808080), transitionBiomes: ['hills', 'snow'] },
            { name: 'snow', heightRange: [0.85, 1.0], color: new THREE.Color(0xfffafa), transitionBiomes: ['mountains'] }
        ];

        // Flag indicating if we're using AI heightmaps or procedural generation
        this.useAIHeightmaps = true;

        // Size of heightmap images in pixels
        this.heightmapSize = 128;
        
        // Queue for terrain processing to prevent too many simultaneous LLM requests
        this.processingQueue = [];
        this.isProcessing = false;
        
        // Initialize LLM context for terrain generation
        this.initializeLLMContext();
    }
    
    // Initialize the LLM context with information about the terrain system
    async initializeLLMContext() {
        try {
            // Store biome transition rules for the LLM
            this.biomeTransitionRules = {};
            
            // Create a biome information object for the LLM
            const biomeInfo = this.biomes.map(biome => ({
                name: biome.name,
                heightRange: biome.heightRange,
                possibleTransitions: biome.transitionBiomes
            }));
            
            // Store this for later use
            this.biomeInfo = biomeInfo;
        } catch (error) {
            console.error("Error initializing LLM context:", error);
        }
    }

    createTerrainGeometry() {
        // Create a plane geometry for the terrain
        const geometry = new THREE.PlaneGeometry(
            this.terrainSize,
            this.terrainSize,
            this.terrainResolution - 1,
            this.terrainResolution - 1
        );

        // Rotate the geometry to be horizontal
        geometry.rotateX(-Math.PI / 2);

        // Add color attribute for vertex coloring
        const colors = new Float32Array(geometry.attributes.position.count * 3);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        return geometry;
    }

    async generateTerrainMesh(chunkX, chunkZ, heightmapData = null) {
        // Clone the base geometry
        const geometry = this.terrainGeometry.clone();
        const positions = geometry.attributes.position.array;
        const colors = geometry.attributes.color.array;

        // Calculate chunk offset in world coordinates
        const offsetX = chunkX * this.terrainSize;
        const offsetZ = chunkZ * this.terrainSize;

        // If heightmap data is not provided and we're using AI heightmaps, generate it
        if (heightmapData === null && this.useAIHeightmaps) {
            // First check if we already have a heightmap in the cache
            const chunkKey = `${chunkX},${chunkZ}`;
            if (this.heightmapCache.has(chunkKey)) {
                heightmapData = this.heightmapCache.get(chunkKey);
            } else {
                // Generate new heightmap data for this chunk
                heightmapData = await this.generateHeightmapForChunk(chunkX, chunkZ);
            }
        }

        // If heightmap data is provided, use it; otherwise use procedural generation
        const useHeightmap = heightmapData !== null;

        // Generate height values and colors for each vertex
        for (let i = 0; i < positions.length; i += 3) {
            // Original X and Z coordinates (Y is up in Three.js)
            const x = positions[i];
            const z = positions[i + 2];

            // World coordinates including chunk offset
            const worldX = x + offsetX;
            const worldZ = z + offsetZ;

            // Generate height using heightmap data or procedural generation
            let height;
            if (useHeightmap && heightmapData.heightValues) {
                // Use pre-computed height values from the heightmap data
                const normalizedX = (x + this.terrainSize/2) / this.terrainSize;
                const normalizedZ = (z + this.terrainSize/2) / this.terrainSize;
                
                // Convert to grid coordinates
                const gridX = Math.floor(normalizedX * (this.terrainResolution - 1));
                const gridZ = Math.floor(normalizedZ * (this.terrainResolution - 1));
                
                // Get height from the pre-computed height values
                const idx = gridZ * this.terrainResolution + gridX;
                height = heightmapData.heightValues[idx] * this.terrainMaxHeight;
            } else if (useHeightmap && heightmapData.data) {
                // Use image data from the heightmap
                const heightmapX = Math.floor(((x + this.terrainSize/2) / this.terrainSize) * heightmapData.width);
                const heightmapZ = Math.floor(((z + this.terrainSize/2) / this.terrainSize) * heightmapData.height);
                
                // Get height from heightmap image data
                const heightmapIndex = (heightmapZ * heightmapData.width + heightmapX) * 4;
                height = (heightmapData.data[heightmapIndex] / 255) * this.terrainMaxHeight;
            } else {
                // Generate procedural height
                height = this.generateTerrainHeight(worldX, worldZ);
            }

            // Apply height to vertex
            positions[i + 1] = height;

            // Calculate vertex color based on height
            const normalizedHeight = height / this.terrainMaxHeight;
            this.setVertexColor(colors, i, normalizedHeight);
        }

        // Update the geometry attributes
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;

        // Compute vertex normals for proper lighting
        geometry.computeVertexNormals();

        // Create mesh with geometry and material
        const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
        mesh.receiveShadow = true;

        // Position the mesh at the chunk coordinates
        mesh.position.set(offsetX, 0, offsetZ);

        // Add the mesh to the scene
        this.scene.add(mesh);

        return mesh;
    }

    generateTerrainHeight(x, z) {
        // Generate procedural terrain height using multiple octaves of noise
        let height = 0;
        let amplitude = this.terrainMaxHeight;
        let frequency = 1 / this.terrainScale;
        let persistence = 0.5;

        // Use multiple octaves of noise for more natural looking terrain
        for (let i = 0; i < 4; i++) {
            height += this.noise2D(x * frequency, z * frequency) * amplitude;
            amplitude *= persistence;
            frequency *= 2;
        }

        return height;
    }

    setVertexColor(colors, index, normalizedHeight) {
        // Set vertex color based on height
        let r, g, b;

        // Find the biome that matches this height
        for (const biome of this.biomes) {
            if (normalizedHeight >= biome.heightRange[0] && normalizedHeight < biome.heightRange[1]) {
                r = biome.color.r;
                g = biome.color.g;
                b = biome.color.b;
                break;
            }
        }

        colors[index] = r;
        colors[index + 1] = g;
        colors[index + 2] = b;
    }

    async generateHeightmapForChunk(chunkX, chunkZ, neighboringChunks = null) {
        // Generate a unique key for this chunk
        const chunkKey = `${chunkX},${chunkZ}`;

        // Check if we already have a heightmap for this chunk in cache
        if (this.heightmapCache.has(chunkKey)) {
            return this.heightmapCache.get(chunkKey);
        }

        // If we have neighboring chunks, we can use them to generate a more coherent heightmap
        if (!neighboringChunks) {
            // Try to generate using LLM first
            try {
                const heightmapData = await this.generateHeightmapWithLLM(chunkX, chunkZ);
                
                // Store in cache
                this.heightmapCache.set(chunkKey, heightmapData);
                
                return heightmapData;
            } catch (error) {
                console.error("Error generating heightmap with LLM:", error);
                // Fall back to procedural generation
                return this.generateProceduralHeightmap(chunkX, chunkZ);
            }
        } else {
            // Use neighboring chunks to generate a coherent heightmap
            return await this.generateNeighborAwareHeightmap(chunkX, chunkZ, neighboringChunks);
        }
    }
    
    async generateHeightmapWithLLM(chunkX, chunkZ) {
        try {
            // Determine the primary biome based on position
            const biome = this.determineBiomeForChunk(chunkX, chunkZ);
            
            // Generate prompt for the image generator
            const prompt = this.createTerrainPrompt(chunkX, chunkZ, biome);
            
            // Use AI to generate a heightmap image
            const result = await websim.imageGen({
                prompt: prompt,
                aspect_ratio: "1:1",
                width: this.heightmapSize,
                height: this.heightmapSize
            });
            
            // Create an image element to load the generated image
            const image = new Image();
            image.crossOrigin = "Anonymous";
            
            // Wait for the image to load
            await new Promise((resolve, reject) => {
                image.onload = resolve;
                image.onerror = reject;
                image.src = result.url;
            });
            
            // Create a canvas to extract the image data
            const canvas = document.createElement('canvas');
            canvas.width = this.heightmapSize;
            canvas.height = this.heightmapSize;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0, this.heightmapSize, this.heightmapSize);
            
            // Get the image data
            const imageData = ctx.getImageData(0, 0, this.heightmapSize, this.heightmapSize);
            
            // Process the heightmap (flattening, smoothing, etc.)
            const processedData = await this.processHeightmap(imageData, chunkX, chunkZ);
            
            // Extract height values from the processed image data
            const heightValues = this.extractHeightValues(processedData);
            
            // Analyze the heightmap to determine terrain features
            const analysis = await this.analyzeHeightmap(processedData, chunkX, chunkZ);
            
            // Create heightmap data object
            const heightmapData = {
                data: processedData.data,
                width: processedData.width,
                height: processedData.height,
                heightValues: heightValues,
                biome: analysis.biome || biome,
                features: analysis.features || [],
                analysisText: analysis.text || "",
                imageUrl: result.url
            };
            
            return heightmapData;
        } catch (error) {
            console.error("Error generating heightmap with LLM:", error);
            throw error;
        }
    }
    
    // Extract height values from image data to a simple array for easier access
    extractHeightValues(imageData) {
        const { width, height, data } = imageData;
        const heightValues = new Array(this.terrainResolution * this.terrainResolution);
        
        // Sample the image data to fill our height grid
        for (let z = 0; z < this.terrainResolution; z++) {
            for (let x = 0; x < this.terrainResolution; x++) {
                // Convert grid coordinates to image coordinates
                const imgX = Math.floor((x / (this.terrainResolution - 1)) * (width - 1));
                const imgZ = Math.floor((z / (this.terrainResolution - 1)) * (height - 1));
                
                // Get the grayscale value (using just the red channel since it's grayscale)
                const idx = (imgZ * width + imgX) * 4;
                const normalizedHeight = data[idx] / 255;
                
                // Store in our grid
                heightValues[z * this.terrainResolution + x] = normalizedHeight;
            }
        }
        
        return heightValues;
    }
    
    // Generate a procedural heightmap for a chunk without using the LLM
    generateProceduralHeightmap(chunkX, chunkZ) {
        // Create a heightmap data object using procedural generation
        const heightValues = new Array(this.terrainResolution * this.terrainResolution);
        
        // Calculate chunk offset in world coordinates
        const offsetX = chunkX * this.terrainSize;
        const offsetZ = chunkZ * this.terrainSize;
        
        // Generate height values for each point in the grid
        for (let z = 0; z < this.terrainResolution; z++) {
            for (let x = 0; x < this.terrainResolution; x++) {
                // Convert grid coordinates to world coordinates
                const normalizedX = x / (this.terrainResolution - 1);
                const normalizedZ = z / (this.terrainResolution - 1);
                
                const worldX = (normalizedX - 0.5) * this.terrainSize + offsetX;
                const worldZ = (normalizedZ - 0.5) * this.terrainSize + offsetZ;
                
                // Generate height using noise
                const height = this.generateTerrainHeight(worldX, worldZ);
                
                // Normalize height and store in array
                const normalizedHeight = height / this.terrainMaxHeight;
                heightValues[z * this.terrainResolution + x] = normalizedHeight;
            }
        }
        
        // Determine biome based on average height
        let totalHeight = 0;
        for (const height of heightValues) {
            totalHeight += height;
        }
        const avgHeight = totalHeight / heightValues.length;
        
        // Find the biome that matches this average height
        let biome = 'plains';
        for (const biomeDef of this.biomes) {
            if (avgHeight >= biomeDef.heightRange[0] && avgHeight < biomeDef.heightRange[1]) {
                biome = biomeDef.name;
                break;
            }
        }
        
        // Create heightmap data object
        const heightmapData = {
            heightValues: heightValues,
            biome: biome,
            features: [],
            width: this.terrainResolution,
            height: this.terrainResolution
        };
        
        return heightmapData;
    }
    
    // Generate a heightmap for a chunk that's aware of its neighbors
    async generateNeighborAwareHeightmap(chunkX, chunkZ, neighboringChunks) {
        try {
            // Gather information about neighboring chunks
            const neighborData = this.analyzeNeighbors(neighboringChunks);
            
            if (neighborData.hasAllNeighbors) {
                // If we have all neighbors, we can use the LLM to predict this chunk
                return await this.generateHeightmapWithNeighborPrediction(chunkX, chunkZ, neighborData);
            } else {
                // If we're missing some neighbors, use the ones we have to constrain the generation
                return await this.generateConstrainedHeightmap(chunkX, chunkZ, neighborData);
            }
        } catch (error) {
            console.error("Error generating neighbor-aware heightmap:", error);
            // Fall back to procedural generation
            return this.generateProceduralHeightmap(chunkX, chunkZ);
        }
    }
    
    // Use the LLM to predict a chunk's heightmap based on its neighbors
    async generateHeightmapWithNeighborPrediction(chunkX, chunkZ, neighborData) {
        try {
            // Get the LLM to predict the biome and features for this chunk
            const prediction = await this.predictChunkProperties(chunkX, chunkZ, neighborData);
            
            // Generate heightmap data based on the prediction
            const heightValues = new Array(this.terrainResolution * this.terrainResolution);
            
            // For each neighbor direction, blend from neighbor height values
            const directions = [
                { name: 'north', dx: 0, dz: -1 },
                { name: 'south', dx: 0, dz: 1 },
                { name: 'east', dx: 1, dz: 0 },
                { name: 'west', dx: -1, dz: 0 },
                { name: 'northeast', dx: 1, dz: -1 },
                { name: 'northwest', dx: -1, dz: -1 },
                { name: 'southeast', dx: 1, dz: 1 },
                { name: 'southwest', dx: -1, dz: 1 }
            ];
            
            // Initialize with base height values derived from prediction
            this.initializeHeightValuesFromPrediction(heightValues, prediction);
            
            // Blend with neighbors along the edges
            this.blendWithNeighbors(heightValues, neighborData.neighbors);
            
            // Apply predicted features
            this.applyPredictedFeatures(heightValues, prediction);
            
            // Add some noise for natural variation
            this.addNaturalVariation(heightValues, prediction);
            
            // Apply flattening for better traversal
            this.flattenAreas(heightValues, prediction);
            
            // Create the heightmap data object
            const heightmapData = {
                heightValues: heightValues,
                biome: prediction.biome,
                features: prediction.features,
                predictionText: prediction.text,
                width: this.terrainResolution,
                height: this.terrainResolution
            };
            
            return heightmapData;
        } catch (error) {
            console.error("Error generating heightmap with neighbor prediction:", error);
            throw error;
        }
    }
    
    // Use the LLM to predict properties for a chunk based on its neighbors
    async predictChunkProperties(chunkX, chunkZ, neighborData) {
        try {
            // Prepare neighbor information for the LLM
            const neighborInfo = Object.entries(neighborData.neighbors).map(([direction, data]) => {
                return {
                    direction,
                    biome: data.biome,
                    features: data.features || []
                };
            });
            
            // Determine the most likely biome based on neighbors
            const biomeVotes = {};
            
            for (const neighbor of neighborInfo) {
                if (!biomeVotes[neighbor.biome]) {
                    biomeVotes[neighbor.biome] = 0;
                }
                biomeVotes[neighbor.biome]++;
            }
            
            // Find the biome with the most votes
            let mostLikelyBiome = 'plains';
            let maxVotes = 0;
            
            for (const [biome, votes] of Object.entries(biomeVotes)) {
                if (votes > maxVotes) {
                    maxVotes = votes;
                    mostLikelyBiome = biome;
                }
            }
            
            // Use the LLM to refine the prediction
            const completion = await websim.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content: `You are a terrain generation expert. Your task is to predict the properties of a terrain chunk based on its neighboring chunks. The world is divided into biomes: ${this.biomes.map(b => b.name).join(', ')}.`
                    },
                    {
                        role: "user",
                        content: `I need to generate a terrain chunk at position [${chunkX}, ${chunkZ}]. Here are the properties of the neighboring chunks:\n\n${neighborInfo.map(n => `${n.direction}: biome=${n.biome}, features=[${n.features.join(', ')}]`).join('\n')}\n\nThe most common neighboring biome is ${mostLikelyBiome}. Please predict:\n1. The most appropriate biome for this chunk that would create a natural transition\n2. 2-4 terrain features that would make sense in this location\n3. Any height patterns I should apply (e.g., gradual slope up from west to east)`
                    }
                ]
            });
            
            const responseText = completion.content;
            
            // Parse the response to extract biome and features
            let predictedBiome = mostLikelyBiome;
            const features = [];
            let heightPattern = '';
            
            // Look for biome information
            for (const biome of this.biomes.map(b => b.name)) {
                if (responseText.toLowerCase().includes(`biome: ${biome}`) || 
                    responseText.toLowerCase().includes(`biome ${biome}`) ||
                    responseText.toLowerCase().includes(`the biome should be ${biome}`) ||
                    responseText.toLowerCase().includes(`the biome is ${biome}`)) {
                    predictedBiome = biome;
                    break;
                }
            }
            
            // Extract features
            const featureWords = ['mountain', 'mountains', 'valley', 'valleys', 'river', 'lake', 'hill', 'hills', 'plain', 'plains', 'plateau', 'cliff', 'canyon', 'forest', 'slope', 'ridge', 'peak', 'basin', 'depression'];
            for (const feature of featureWords) {
                if (responseText.toLowerCase().includes(feature) && !features.includes(feature)) {
                    features.push(feature);
                }
            }
            
            // Look for height pattern information
            if (responseText.toLowerCase().includes('slope') || 
                responseText.toLowerCase().includes('gradient') ||
                responseText.toLowerCase().includes('elevation')) {
                // Extract the relevant section
                const heightLines = responseText.split('\n').filter(line => 
                    line.toLowerCase().includes('height') || 
                    line.toLowerCase().includes('slope') || 
                    line.toLowerCase().includes('gradient') ||
                    line.toLowerCase().includes('elevation'));
                
                if (heightLines.length > 0) {
                    heightPattern = heightLines.join(' ');
                }
            }
            
            return {
                biome: predictedBiome,
                features: features.slice(0, 4), // Limit to 4 features
                heightPattern,
                text: responseText
            };
            
        } catch (error) {
            console.error("Error predicting chunk properties:", error);
            
            // Return a default prediction based on neighbor voting
            return {
                biome: mostLikelyBiome,
                features: [],
                heightPattern: '',
                text: ''
            };
        }
    }
    
    // Initialize height values based on the LLM prediction
    initializeHeightValuesFromPrediction(heightValues, prediction) {
        // Get the typical height range for the predicted biome
        let minHeight = 0.2;
        let maxHeight = 0.7;
        
        for (const biome of this.biomes) {
            if (biome.name === prediction.biome) {
                minHeight = biome.heightRange[0];
                maxHeight = biome.heightRange[1];
                break;
            }
        }
        
        // Initialize with random heights in the appropriate range
        const midHeight = (minHeight + maxHeight) / 2;
        const heightRange = (maxHeight - minHeight) * 0.8; // 80% of the range to avoid extremes
        
        // Apply height pattern if available
        let slopeX = 0;
        let slopeZ = 0;
        
        if (prediction.heightPattern) {
            const pattern = prediction.heightPattern.toLowerCase();
            
            // Detect slope directions
            if (pattern.includes('west to east') || pattern.includes('left to right')) {
                slopeX = 0.2;
            } else if (pattern.includes('east to west') || pattern.includes('right to left')) {
                slopeX = -0.2;
            }
            
            if (pattern.includes('north to south') || pattern.includes('top to bottom')) {
                slopeZ = 0.2;
            } else if (pattern.includes('south to north') || pattern.includes('bottom to top')) {
                slopeZ = -0.2;
            }
        }
        
        // Apply base heights with slopes
        for (let z = 0; z < this.terrainResolution; z++) {
            for (let x = 0; x < this.terrainResolution; x++) {
                const normalizedX = x / (this.terrainResolution - 1);
                const normalizedZ = z / (this.terrainResolution - 1);
                
                // Apply slope
                const slopeHeight = (normalizedX - 0.5) * slopeX + (normalizedZ - 0.5) * slopeZ;
                
                // Apply noise
                const noise = (Math.random() * 2 - 1) * 0.1;
                
                // Combine for final height
                const finalHeight = midHeight + slopeHeight + noise * heightRange;
                
                // Clamp to valid range
                heightValues[z * this.terrainResolution + x] = Math.max(0, Math.min(1, finalHeight));
            }
        }
    }
    
    // Blend height values with neighboring chunks along edges
    blendWithNeighbors(heightValues, neighbors) {
        const blendWidth = Math.floor(this.terrainResolution * 0.15); // 15% blend width
        
        // Blend with north neighbor
        if (neighbors.north && neighbors.north.heightValues) {
            for (let x = 0; x < this.terrainResolution; x++) {
                for (let z = 0; z < blendWidth; z++) {
                    const blendFactor = (blendWidth - z) / blendWidth;
                    const thisIdx = z * this.terrainResolution + x;
                    const neighborIdx = (this.terrainResolution - 1) * this.terrainResolution + x;
                    
                    heightValues[thisIdx] = neighbors.north.heightValues[neighborIdx] * blendFactor + 
                                          heightValues[thisIdx] * (1 - blendFactor);
                }
            }
        }
        
        // Blend with south neighbor
        if (neighbors.south && neighbors.south.heightValues) {
            for (let x = 0; x < this.terrainResolution; x++) {
                for (let z = this.terrainResolution - blendWidth; z < this.terrainResolution; z++) {
                    const blendFactor = (z - (this.terrainResolution - blendWidth)) / blendWidth;
                    const thisIdx = z * this.terrainResolution + x;
                    const neighborIdx = 0 * this.terrainResolution + x;
                    
                    heightValues[thisIdx] = neighbors.south.heightValues[neighborIdx] * blendFactor + 
                                          heightValues[thisIdx] * (1 - blendFactor);
                }
            }
        }
        
        // Blend with west neighbor
        if (neighbors.west && neighbors.west.heightValues) {
            for (let z = 0; z < this.terrainResolution; z++) {
                for (let x = 0; x < blendWidth; x++) {
                    const blendFactor = (blendWidth - x) / blendWidth;
                    const thisIdx = z * this.terrainResolution + x;
                    const neighborIdx = z * this.terrainResolution + (this.terrainResolution - 1);
                    
                    heightValues[thisIdx] = neighbors.west.heightValues[neighborIdx] * blendFactor + 
                                          heightValues[thisIdx] * (1 - blendFactor);
                }
            }
        }
        
        // Blend with east neighbor
        if (neighbors.east && neighbors.east.heightValues) {
            for (let z = 0; z < this.terrainResolution; z++) {
                for (let x = this.terrainResolution - blendWidth; x < this.terrainResolution; x++) {
                    const blendFactor = (x - (this.terrainResolution - blendWidth)) / blendWidth;
                    const thisIdx = z * this.terrainResolution + x;
                    const neighborIdx = z * this.terrainResolution + 0;
                    
                    heightValues[thisIdx] = neighbors.east.heightValues[neighborIdx] * blendFactor + 
                                          heightValues[thisIdx] * (1 - blendFactor);
                }
            }
        }
    }
    
    // Apply predicted features to the heightmap
    applyPredictedFeatures(heightValues, prediction) {
        if (!prediction.features || prediction.features.length === 0) {
            return;
        }
        
        // Apply each feature type
        for (const feature of prediction.features) {
            const featureLower = feature.toLowerCase();
            
            if (featureLower.includes('mountain') || featureLower.includes('peak')) {
                // Add mountains or peaks
                const numPeaks = 1 + Math.floor(Math.random() * 3);
                
                for (let i = 0; i < numPeaks; i++) {
                    const centerX = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                    const centerZ = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                    const radius = Math.floor(this.terrainResolution * 0.1) + Math.floor(Math.random() * this.terrainResolution * 0.15);
                    const height = 0.7 + Math.random() * 0.3; // Mountains are tall
                    
                    this.applyFeature(heightValues, centerX, centerZ, radius, height, 'peak');
                }
            } else if (featureLower.includes('hill')) {
                // Add hills (lower than mountains)
                const numHills = 2 + Math.floor(Math.random() * 4);
                
                for (let i = 0; i < numHills; i++) {
                    const centerX = Math.floor(Math.random() * this.terrainResolution);
                    const centerZ = Math.floor(Math.random() * this.terrainResolution);
                    const radius = Math.floor(this.terrainResolution * 0.05) + Math.floor(Math.random() * this.terrainResolution * 0.1);
                    const height = 0.4 + Math.random() * 0.3; // Hills are medium height
                    
                    this.applyFeature(heightValues, centerX, centerZ, radius, height, 'hill');
                }
            } else if (featureLower.includes('valley') || featureLower.includes('depression') || featureLower.includes('basin')) {
                // Add valleys (depressions)
                const centerX = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                const centerZ = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                const radius = Math.floor(this.terrainResolution * 0.2) + Math.floor(Math.random() * this.terrainResolution * 0.2);
                const height = 0.1 + Math.random() * 0.2; // Valleys are low
                
                this.applyFeature(heightValues, centerX, centerZ, radius, height, 'valley');
            } else if (featureLower.includes('plateau')) {
                // Add plateau (flat elevated area)
                const centerX = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                const centerZ = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                const radius = Math.floor(this.terrainResolution * 0.15) + Math.floor(Math.random() * this.terrainResolution * 0.15);
                const height = 0.5 + Math.random() * 0.2; // Plateaus are medium-high
                
                this.applyFeature(heightValues, centerX, centerZ, radius, height, 'plateau');
            } else if (featureLower.includes('ridge')) {
                // Add ridge (linear elevation)
                const horizontal = Math.random() > 0.5; // Random orientation
                const position = Math.floor(this.terrainResolution * 0.3) + Math.floor(Math.random() * this.terrainResolution * 0.4);
                const width = Math.floor(this.terrainResolution * 0.05) + Math.floor(Math.random() * this.terrainResolution * 0.05);
                const height = 0.6 + Math.random() * 0.2; // Ridges are fairly high
                
                if (horizontal) {
                    // Horizontal ridge
                    for (let x = 0; x < this.terrainResolution; x++) {
                        for (let z = position - width; z <= position + width; z++) {
                            if (z >= 0 && z < this.terrainResolution) {
                                const distance = Math.abs(z - position) / width;
                                const factor = Math.max(0, 1 - distance);
                                const idx = z * this.terrainResolution + x;
                                
                                // Apply ridge height with falloff
                                heightValues[idx] = Math.max(heightValues[idx], height * factor);
                            }
                        }
                    }
                } else {
                    // Vertical ridge
                    for (let z = 0; z < this.terrainResolution; z++) {
                        for (let x = position - width; x <= position + width; x++) {
                            if (x >= 0 && x < this.terrainResolution) {
                                const distance = Math.abs(x - position) / width;
                                const factor = Math.max(0, 1 - distance);
                                const idx = z * this.terrainResolution + x;
                                
                                // Apply ridge height with falloff
                                heightValues[idx] = Math.max(heightValues[idx], height * factor);
                            }
                        }
                    }
                }
            }
        }
    }
    
    // Apply a feature (mountain, hill, valley, etc.) at the specified position
    applyFeature(heightValues, centerX, centerZ, radius, height, type) {
        const isElevation = type === 'peak' || type === 'hill' || type === 'plateau';
        
        for (let z = 0; z < this.terrainResolution; z++) {
            for (let x = 0; x < this.terrainResolution; x++) {
                const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
                
                if (distance < radius) {
                    let factor;
                    
                    if (type === 'plateau' && distance < radius * 0.7) {
                        // Flat top for plateaus
                        factor = 1.0;
                    } else {
                        // Smooth falloff for other features
                        factor = Math.max(0, 1 - (distance / radius));
                        
                        // Different falloff profiles for different features
                        if (type === 'peak') {
                            // Sharper peaks
                            factor = Math.pow(factor, 1.5);
                        } else if (type === 'valley') {
                            // Smoother valleys
                            factor = Math.pow(factor, 0.8);
                        }
                    }
                    
                    const idx = z * this.terrainResolution + x;
                    
                    if (isElevation) {
                        // For elevations, raise the terrain
                        heightValues[idx] = Math.max(heightValues[idx], height * factor);
                    } else {
                        // For depressions, lower the terrain
                        heightValues[idx] = heightValues[idx] * (1 - factor) + height * factor;
                    }
                }
            }
        }
    }
    
    // Add natural variation to make the terrain more interesting
    addNaturalVariation(heightValues, prediction) {
        // Add some noise to the height values
        const noiseStrength = 0.05; // 5% noise
        
        for (let i = 0; i < heightValues.length; i++) {
            const noise = (Math.random() * 2 - 1) * noiseStrength;
            heightValues[i] = Math.max(0, Math.min(1, heightValues[i] + noise));
        }
    }
    
    // Flatten areas to make the terrain more traversable
    flattenAreas(heightValues, prediction) {
        // Number of areas to flatten
        const numAreas = 2 + Math.floor(Math.random() * 3);
        
        for (let i = 0; i < numAreas; i++) {
            const centerX = Math.floor(Math.random() * this.terrainResolution);
            const centerZ = Math.floor(Math.random() * this.terrainResolution);
            const radius = Math.floor(this.terrainResolution * 0.05) + Math.floor(Math.random() * this.terrainResolution * 0.1);
            
            // Sample the height at the center point
            const centerIdx = centerZ * this.terrainResolution + centerX;
            const targetHeight = heightValues[centerIdx];
            
            // Apply flattening around the center point
            for (let z = 0; z < this.terrainResolution; z++) {
                for (let x = 0; x < this.terrainResolution; x++) {
                    const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
                    
                    if (distance < radius) {
                        const factor = Math.max(0, 1 - (distance / radius));
                        const idx = z * this.terrainResolution + x;
                        
                        // Blend current height with target height
                        heightValues[idx] = heightValues[idx] * (1 - factor) + targetHeight * factor;
                    }
                }
            }
        }
    }
    
    // Generate a constrained heightmap that respects existing neighbors but fills in gaps
    async generateConstrainedHeightmap(chunkX, chunkZ, neighborData) {
        // Similar to generateHeightmapWithNeighborPrediction but works with partial data
        // First, determine the most likely biome based on available neighbors
        const biomeVotes = {};
        
        for (const [direction, data] of Object.entries(neighborData.neighbors)) {
            if (data && data.biome) {
                if (!biomeVotes[data.biome]) {
                    biomeVotes[data.biome] = 0;
                }
                biomeVotes[data.biome]++;
            }
        }
        
        // Find the biome with the most votes
        let mostLikelyBiome = 'plains';
        let maxVotes = 0;
        
        for (const [biome, votes] of Object.entries(biomeVotes)) {
            if (votes > maxVotes) {
                maxVotes = votes;
                mostLikelyBiome = biome;
            }
        }
        
        // If we have no votes, use noise to determine a biome
        if (maxVotes === 0) {
            mostLikelyBiome = this.determineBiomeForChunk(chunkX, chunkZ);
        }
        
        // Create a simple prediction
        const prediction = {
            biome: mostLikelyBiome,
            features: [],
            heightPattern: '',
            text: ''
        };
        
        // Initialize height values
        const heightValues = new Array(this.terrainResolution * this.terrainResolution);
        this.initializeHeightValuesFromPrediction(heightValues, prediction);
        
        // Blend with available neighbors
        this.blendWithNeighbors(heightValues, neighborData.neighbors);
        
        // Add natural variation
        this.addNaturalVariation(heightValues, prediction);
        
        // Flatten some areas
        this.flattenAreas(heightValues, prediction);
        
        // Create the heightmap data object
        const heightmapData = {
            heightValues: heightValues,
            biome: prediction.biome,
            features: prediction.features,
            width: this.terrainResolution,
            height: this.terrainResolution
        };
        
        return heightmapData;
    }
    
    // Analyze neighboring chunks to extract useful information
    analyzeNeighbors(neighboringChunks) {
        const neighbors = {};
        let hasAllNeighbors = true;
        
        // Process each neighbor direction
        const directions = ['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'];
        
        for (const direction of directions) {
            if (neighboringChunks[direction] && 
                (neighboringChunks[direction].heightmapData || neighboringChunks[direction].heightValues)) {
                
                const neighbor = neighboringChunks[direction];
                neighbors[direction] = {
                    biome: neighbor.heightmapData?.biome || neighbor.biome || 'unknown',
                    features: neighbor.heightmapData?.features || neighbor.features || [],
                    heightValues: neighbor.heightmapData?.heightValues || neighbor.heightValues
                };
            } else {
                // Missing neighbor
                hasAllNeighbors = false;
                
                // For cardinal directions, this is more important
                if (['north', 'south', 'east', 'west'].includes(direction)) {
                    neighbors[direction] = null;
                }
            }
        }
        
        return {
            neighbors,
            hasAllNeighbors
        };
    }
    
    // Determine the most appropriate biome for a chunk based on its position
    determineBiomeForChunk(chunkX, chunkZ) {
        // Use noise to determine the primary biome
        const noiseScale = 0.005; // Large scale noise for biome regions
        const biomeNoise = this.noise2D(chunkX * noiseScale, chunkZ * noiseScale) * 0.5 + 0.5;
        
        // Find the biome that matches this noise value
        for (const biome of this.biomes) {
            if (biomeNoise >= biome.heightRange[0] && biomeNoise < biome.heightRange[1]) {
                return biome.name;
            }
        }
        
        // Default to plains if no match
        return 'plains';
    }

    createTerrainPrompt(chunkX, chunkZ, biome) {
        // Create the prompt for the image generator
        let prompt = `Generate a grayscale heightmap for ${biome} terrain. `;
        prompt += `Use white for high terrain and black for low terrain. `;
        prompt += `The heightmap should be seamless and suitable for a 3D terrain in a video game. `;
        prompt += `Create a realistic terrain pattern with natural features for a ${biome} biome, no text, no symbols, just pure heightmap.`;
        
        // Add specific features based on biome
        if (biome === 'mountains') {
            prompt += ` Include tall peaks, steep slopes, and some small plateaus.`;
        } else if (biome === 'plains') {
            prompt += ` Include gentle rolling hills, flat areas, and slight undulations.`;
        } else if (biome === 'forest') {
            prompt += ` Include mild hills, small depressions, and varied terrain suitable for trees.`;
        } else if (biome === 'beach') {
            prompt += ` Include dunes, gentle slopes, and transitions from water to land.`;
        } else if (biome === 'hills') {
            prompt += ` Include multiple medium-height hills, valleys, and rolling terrain.`;
        }
        
        return prompt;
    }

    async processHeightmap(imageData, chunkX, chunkZ) {
        // Create a copy of the image data to modify
        const canvas = document.createElement('canvas');
        canvas.width = imageData.width;
        canvas.height = imageData.height;
        const ctx = canvas.getContext('2d');
        ctx.putImageData(imageData, 0, 0);

        // Flatten some areas for better traversal
        this.flattenAreasInImage(ctx, imageData);

        // Get the processed image data
        return ctx.getImageData(0, 0, imageData.width, imageData.height);
    }

    flattenAreasInImage(ctx, imageData) {
        // Create areas that are more flat for better traversal
        const { width, height } = imageData;
        const data = ctx.getImageData(0, 0, width, height);

        // Identify potential flat areas (e.g., plateaus, valleys)
        const flatAreas = this.identifyFlatAreasInImage(data);

        // Flatten these areas
        for (const area of flatAreas) {
            const { x, y, radius, height } = area;

            // Apply a circular flattening mask
            for (let px = x - radius; px < x + radius; px++) {
                for (let py = y - radius; py < y + radius; py++) {
                    if (px >= 0 && px < width && py >= 0 && py < height) {
                        const distance = Math.sqrt((px - x) ** 2 + (py - y) ** 2);
                        if (distance < radius) {
                            const smoothFactor = 1 - (distance / radius);
                            const idx = (py * width + px) * 4;

                            // Blend current height with target height based on distance
                            const currentHeight = data.data[idx];
                            const newHeight = Math.round(currentHeight * (1 - smoothFactor) + height * smoothFactor);

                            data.data[idx] = newHeight;
                            data.data[idx + 1] = newHeight;
                            data.data[idx + 2] = newHeight;
                        }
                    }
                }
            }
        }

        // Put the modified data back to the canvas
        ctx.putImageData(data, 0, 0);
    }

    identifyFlatAreasInImage(imageData) {
        // Analyze the heightmap to find good candidates for flat areas
        const { width, height } = imageData;
        const areas = [];

        // Generate some random flat areas
        const numAreas = 3 + Math.floor(Math.random() * 3); // 3-5 flat areas

        for (let i = 0; i < numAreas; i++) {
            const x = Math.floor(width * 0.2) + Math.floor(Math.random() * (width * 0.6));
            const y = Math.floor(height * 0.2) + Math.floor(Math.random() * (height * 0.6));
            const radius = Math.floor(width * 0.05) + Math.floor(Math.random() * (width * 0.1)); // 5-15% of width

            // Sample the height at the center point
            const idx = (y * width + x) * 4;
            const flatHeight = imageData.data[idx];

            areas.push({ x, y, radius, height: flatHeight });
        }

        return areas;
    }

    async analyzeHeightmap(heightmapData, chunkX, chunkZ) {
        try {
            // See if we already have an analysis for this chunk
            const chunkKey = `${chunkX},${chunkZ}`;
            if (this.terrainAnalysisCache.has(chunkKey)) {
                return this.terrainAnalysisCache.get(chunkKey);
            }
            
            // Convert heightmap to data URL for AI processing
            const canvas = document.createElement('canvas');
            canvas.width = heightmapData.width;
            canvas.height = heightmapData.height;
            const ctx = canvas.getContext('2d');
            ctx.putImageData(heightmapData, 0, 0);
            const imageDataUrl = canvas.toDataURL();

            // Request AI to analyze the generated heightmap
            const completion = await websim.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content: "You are a terrain analysis expert. Analyze heightmaps and describe the terrain features."
                    },
                    {
                        role: "user",
                        content: [
                            {
                                type: "text",
                                text: `Analyze this grayscale heightmap image for chunk [${chunkX},${chunkZ}]. Identify key terrain features and describe them. Then determine the dominant biome type for this terrain from these options: ocean, beach, plains, forest, hills, mountains, snow.`
                            },
                            {
                                type: "image_url",
                                image_url: { url: imageDataUrl }
                            }
                        ]
                    }
                ]
            });

            // Extract biome information from the analysis
            const analysisText = completion.content;

            // Try to identify the biome from the text
            let biome = 'unknown';
            for (const biomeDef of this.biomes) {
                if (analysisText.toLowerCase().includes(biomeDef.name)) {
                    biome = biomeDef.name;
                    break;
                }
            }
            
            // If no biome was found, determine based on most common heights
            if (biome === 'unknown') {
                biome = this.determineBiomeForChunk(chunkX, chunkZ);
            }

            // Simple feature extraction
            const features = [];
            const featureWords = ['mountain', 'valley', 'river', 'lake', 'hill', 'plain', 'plateau', 'cliff', 'canyon'];
            for (const feature of featureWords) {
                if (analysisText.toLowerCase().includes(feature) && !features.includes(feature)) {
                    features.push(feature);
                }
            }

            // Create analysis result
            const analysis = {
                biome,
                features,
                text: analysisText
            };
            
            // Cache the analysis
            this.terrainAnalysisCache.set(chunkKey, analysis);

            return analysis;
        } catch (error) {
            console.error("Error analyzing heightmap:", error);
            
            // Return a default analysis if there's an error
            const defaultBiome = this.determineBiomeForChunk(chunkX, chunkZ);
            return { biome: defaultBiome, features: [], text: '' };
        }
    }
}