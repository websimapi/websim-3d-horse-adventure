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

        console.log(`Generating heightmap for chunk [${chunkX},${chunkZ}]`);

        try {
            let heightmapData;

            // If we have neighboring chunks, we can use them to generate a more coherent heightmap
            if (neighboringChunks && Object.keys(neighboringChunks).length > 0) {
                // Use the neighbors to generate a coherent heightmap
                heightmapData = await this.generateHeightmapWithNeighbors(chunkX, chunkZ, neighboringChunks);
            } else {
                // Generate a new standalone heightmap
                heightmapData = await this.generateHeightmapWithLLM(chunkX, chunkZ);
            }

            // Store in cache
            this.heightmapCache.set(chunkKey, heightmapData);

            return heightmapData;
        } catch (error) {
            console.error(`Error generating heightmap for chunk [${chunkX},${chunkZ}]:`, error);
            // Fall back to procedural generation
            return this.generateProceduralHeightmap(chunkX, chunkZ);
        }
    }

    async generateHeightmapWithLLM(chunkX, chunkZ) {
        try {
            // Determine the primary biome based on position
            const biome = this.determineBiomeForChunk(chunkX, chunkZ);

            // Generate prompt for the image generator with the improved prompting
            const prompt = this.createTerrainPrompt(chunkX, chunkZ, biome);

            console.log(`Generating heightmap image for ${biome} biome...`);
            // Use AI to generate a heightmap image
            const result = await websim.imageGen({
                prompt: prompt,
                aspect_ratio: "1:1",
                width: this.heightmapSize,
                height: this.heightmapSize
            });

            console.log(`Successfully generated heightmap image.`);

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

            console.log(`Processing heightmap...`);
            // Process the heightmap (enhanced processing with new methods)
            const processedData = await this.processHeightmap(imageData, chunkX, chunkZ);

            // Extract height values from the processed image data
            const heightValues = this.extractHeightValues(processedData);

            console.log(`Analyzing heightmap...`);
            // Analyze the heightmap to determine terrain features with improved analysis
            const analysis = await this.analyzeHeightmap(processedData, chunkX, chunkZ);

            console.log(`Heightmap analysis complete: ${analysis.biome} biome identified.`);

            // Create heightmap data object
            const heightmapData = {
                data: processedData.data,
                width: processedData.width,
                height: processedData.height,
                heightValues: heightValues,
                biome: analysis.biome || biome,
                features: analysis.features || [],
                traversability: analysis.traversability || 'moderate',
                stats: analysis.stats || {},
                analysisText: analysis.text || "",
                imageUrl: result.url
            };

            return heightmapData;
        } catch (error) {
            console.error("Error generating heightmap with LLM:", error);
            throw error;
        }
    }

    createTerrainPrompt(chunkX, chunkZ, biome) {
        // Base prompt for a top-down grayscale heightmap where white is high and black is low
        let basePrompt = "Create a top-down grayscale heightmap for terrain where white represents high elevation and black represents low elevation. ";
        
        // Add specific details based on biome
        let biomeDetails = "";
        let features = "";
        
        // Use chunk coordinates as a seed for variety
        const seed = chunkX * 1000 + chunkZ;
        const random = new Math.seedrandom(seed.toString());
        
        // Customize based on biome type
        switch(biome.toLowerCase()) {
            case 'ocean':
                biomeDetails = "This is an ocean biome with mostly deep water (dark) and some shallower areas (slightly lighter). ";
                features = "Include some underwater trenches, seamounts, and gentle underwater hills. " + 
                           "The water should be mostly deep (very dark) with gradual transitions to shallow areas near possible land.";
                break;
                
            case 'beach':
                biomeDetails = "This is a coastal beach biome transitioning from water to sand. ";
                features = "Feature a smooth transition from water (dark) to beach (medium gray) with some sand dunes and small coastal features. " + 
                          "Add some small coastal cliffs, tide pools, or sandbars for variation.";
                break;
                
            case 'plains':
                biomeDetails = "This is a plains biome with mostly flat to gently rolling terrain. ";
                if (random() > 0.7) {
                    features = "Include some small hills, shallow valleys, and occasional low plateaus. " + 
                              "The terrain should be predominantly flat (medium gray) with subtle height variations.";
                } else {
                    features = "Create gentle rolling hills with some flat areas and occasional dry riverbeds. " + 
                              "Add some minor elevation changes throughout to break up the flatness.";
                }
                break;
                
            case 'forest':
                biomeDetails = "This is a forest biome with varied terrain supporting dense tree growth. ";
                if (random() > 0.5) {
                    features = "Include rolling hills, small valleys, and clearings. " + 
                              "Create enough height variation to suggest a vibrant forest ecosystem with paths and streams.";
                } else {
                    features = "Design terrain with forested ridges, sheltered valleys, and occasional clearings. " + 
                              "Add some gentle slopes and plateaus where forest growth might be thickest.";
                }
                break;
                
            case 'hills':
                biomeDetails = "This is a hilly biome with significant terrain variation. ";
                features = "Create prominent hills and valleys with varied elevations. " + 
                          "Include some steeper slopes, plateaus, and winding valleys between the hills. " + 
                          "The terrain should have significant contrast between high and low areas.";
                break;
                
            case 'mountains':
                biomeDetails = "This is a mountain biome with dramatic elevation changes. ";
                if (random() > 0.3) {
                    features = "Create jagged mountain peaks, steep valleys, and dramatic cliffs. " + 
                              "Include mountain ridges, high plateaus, and sharp elevation contrasts.";
                } else {
                    features = "Design a mountain range with multiple peaks, steep slopes, and alpine valleys. " + 
                              "Add some high plateaus, mountain lakes, and possible snow-capped summits (very bright).";
                }
                break;
                
            case 'snow':
                biomeDetails = "This is a snowy biome with high-elevation frozen terrain. ";
                features = "Create snow-covered mountains, frozen plateaus, and ice formations. " + 
                          "The terrain should be predominantly high elevation (bright) with some dramatic glacier valleys and snow drifts.";
                break;
                
            default:
                // Generic terrain if biome is not recognized
                biomeDetails = "Create varied terrain with mixed features. ";
                features = "Include a mix of flat areas, hills, and some higher elevation points. " + 
                          "Create natural-looking terrain with organic shapes and varied elevation.";
        }
        
        // Add variety based on chunk coordinates
        const varietyFeatures = [];
        
        // Add rivers sometimes
        if (random() > 0.7) {
            varietyFeatures.push("winding river valley");
        }
        
        // Add cliff features sometimes
        if (random() > 0.8) {
            varietyFeatures.push("dramatic cliff face");
        }
        
        // Add crater or special depression sometimes
        if (random() > 0.9) {
            varietyFeatures.push("circular depression or crater");
        }
        
        // Add plateaus sometimes
        if (random() > 0.75) {
            varietyFeatures.push("flat-topped plateau");
        }
        
        // Add variety features to the prompt if any were selected
        let varietyPrompt = "";
        if (varietyFeatures.length > 0) {
            varietyPrompt = "Also include a " + varietyFeatures.join(" and a ") + " somewhere in the terrain. ";
        }
        
        // Final prompt assembly
        const finalPrompt = basePrompt + biomeDetails + features + varietyPrompt + 
                           "Ensure natural, realistic terrain patterns with good contrast between elevations. " +
                           "The heightmap should be seamless and tileable at its edges.";
        
        return finalPrompt;
    }

    async generateHeightmapWithNeighbors(chunkX, chunkZ, neighboringChunks) {
        // Generate a heightmap that is coherent with its neighbors
        try {
            // Analyze neighboring chunks to determine appropriate biome and features
            const neighborAnalysis = this.analyzeNeighborChunks(neighboringChunks);

            // If no clear biome indication from neighbors, use position-based determination
            const biome = neighborAnalysis.dominantBiome || this.determineBiomeForChunk(chunkX, chunkZ);

            // Generate a terrain prompt that takes neighbors into account
            let prompt = this.createTerrainPrompt(chunkX, chunkZ, biome);

            // Add neighbor context to the prompt
            prompt += ` Ensure seamless transitions with neighboring terrain: `;

            // Add information about each directional neighbor
            const directions = ['north', 'south', 'east', 'west'];
            for (const direction of directions) {
                if (neighboringChunks[direction] && neighboringChunks[direction].heightmapData) {
                    const neighborBiome = neighboringChunks[direction].heightmapData.biome || 'unknown';
                    prompt += `${direction}=${neighborBiome}, `;
                }
            }

            // Use AI to generate the heightmap with neighbor awareness
            const result = await websim.imageGen({
                prompt: prompt,
                aspect_ratio: "1:1",
                width: this.heightmapSize,
                height: this.heightmapSize
            });

            // Load the image
            const image = new Image();
            image.crossOrigin = "Anonymous";

            await new Promise((resolve, reject) => {
                image.onload = resolve;
                image.onerror = reject;
                image.src = result.url;
            });

            // Extract image data
            const canvas = document.createElement('canvas');
            canvas.width = this.heightmapSize;
            canvas.height = this.heightmapSize;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0, this.heightmapSize, this.heightmapSize);

            let imageData = ctx.getImageData(0, 0, this.heightmapSize, this.heightmapSize);

            // Apply height-blending with neighboring chunks for seamless transitions
            imageData = this.blendWithNeighbors(imageData, neighboringChunks);

            // Process the heightmap
            const processedData = await this.processHeightmap(imageData, chunkX, chunkZ);

            // Extract height values
            const heightValues = this.extractHeightValues(processedData);

            // Analyze the heightmap
            const analysis = await this.analyzeHeightmap(processedData, chunkX, chunkZ);

            // Create heightmap data object
            const heightmapData = {
                data: processedData.data,
                width: processedData.width,
                height: processedData.height,
                heightValues: heightValues,
                biome: analysis.biome || biome,
                features: analysis.features || [],
                traversability: analysis.traversability || 'moderate',
                stats: analysis.stats || {},
                analysisText: analysis.text || "",
                imageUrl: result.url,
                neighborContext: neighborAnalysis
            };

            return heightmapData;
        } catch (error) {
            console.error("Error generating heightmap with neighbors:", error);
            throw error;
        }
    }

    blendWithNeighbors(imageData, neighboringChunks) {
        // Blend the heightmap with neighboring chunks for seamless transitions
        const { width, height } = imageData;
        const data = imageData.data;

        // Define the directions and their corresponding edges
        const directions = [
            { name: 'north', edge: 'top', offsetX: 0, offsetY: -1 },
            { name: 'south', edge: 'bottom', offsetX: 0, offsetY: 1 },
            { name: 'east', edge: 'right', offsetX: 1, offsetY: 0 },
            { name: 'west', edge: 'left', offsetX: -1, offsetY: 0 }
        ];

        // For each direction, blend with the corresponding neighbor if it exists
        for (const { name, edge, offsetX, offsetY } of directions) {
            const neighbor = neighboringChunks[name];
            if (!neighbor || !neighbor.heightmapData) continue;

            const neighborData = neighbor.heightmapData;
            let neighborHeights;

            // Get neighbor heights either from data or heightValues
            if (neighborData.heightValues) {
                neighborHeights = this.heightValuesToImageData(neighborData.heightValues, width, height);
            } else if (neighborData.data) {
                neighborHeights = neighborData.data;
            } else {
                continue; // Skip if no usable height data
            }

            // Blend width (10% of the image)
            const blendWidth = Math.floor(width * 0.1);

            // Apply blending based on the edge
            this.blendEdge(data, neighborHeights, edge, blendWidth, width, height);
        }

        return imageData;
    }

    heightValuesToImageData(heightValues, width, height) {
        // Convert height values array to image data format
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        const imageData = ctx.createImageData(width, height);
        const gridSize = Math.sqrt(heightValues.length);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                // Map to grid coordinates
                const gridX = Math.floor((x / width) * gridSize);
                const gridY = Math.floor((y / height) * gridSize);

                // Get height value
                const heightIdx = gridY * gridSize + gridX;
                const value = Math.floor(heightValues[heightIdx] * 255);

                // Set in image data
                const idx = (y * width + x) * 4;
                imageData.data[idx] = value;
                imageData.data[idx + 1] = value;
                imageData.data[idx + 2] = value;
                imageData.data[idx + 3] = 255; // Alpha
            }
        }

        return imageData;
    }

    blendEdge(targetData, neighborData, edge, blendWidth, width, height) {
        // Blend the edge of the target data with the neighbor data

        switch (edge) {
            case 'top': 
                // Blend top edge with neighbor's bottom edge
                for (let y = 0; y < blendWidth; y++) {
                    for (let x = 0; x < width; x++) {
                        const blendFactor = (blendWidth - y) / blendWidth; // 1 at edge, 0 at blendWidth

                        // Target pixel
                        const targetIdx = (y * width + x) * 4;

                        // Corresponding pixel in neighbor (from bottom edge)
                        const neighborY = height - blendWidth + y;
                        const neighborIdx = (neighborY * width + x) * 4;

                        // Blend heights
                        const targetHeight = targetData[targetIdx];
                        const neighborHeight = neighborData[neighborIdx];
                        const blendedHeight = Math.round(neighborHeight * blendFactor + targetHeight * (1 - blendFactor));

                        // Apply blended height
                        targetData[targetIdx] = blendedHeight;
                        targetData[targetIdx + 1] = blendedHeight;
                        targetData[targetIdx + 2] = blendedHeight;
                    }
                }
                break;

            case 'bottom':
                // Blend bottom edge with neighbor's top edge
                for (let y = height - blendWidth; y < height; y++) {
                    for (let x = 0; x < width; x++) {
                        const blendFactor = (y - (height - blendWidth)) / blendWidth; // 0 at start of blend, 1 at edge

                        // Target pixel
                        const targetIdx = (y * width + x) * 4;

                        // Corresponding pixel in neighbor (from top edge)
                        const neighborY = blendWidth - (height - y);
                        const neighborIdx = (neighborY * width + x) * 4;

                        // Blend heights
                        const targetHeight = targetData[targetIdx];
                        const neighborHeight = neighborData[neighborIdx];
                        const blendedHeight = Math.round(neighborHeight * blendFactor + targetHeight * (1 - blendFactor));

                        // Apply blended height
                        targetData[targetIdx] = blendedHeight;
                        targetData[targetIdx + 1] = blendedHeight;
                        targetData[targetIdx + 2] = blendedHeight;
                    }
                }
                break;

            case 'left':
                // Blend left edge with neighbor's right edge
                for (let x = 0; x < blendWidth; x++) {
                    for (let y = 0; y < height; y++) {
                        const blendFactor = (blendWidth - x) / blendWidth; // 1 at edge, 0 at blendWidth

                        // Target pixel
                        const targetIdx = (y * width + x) * 4;

                        // Corresponding pixel in neighbor (from right edge)
                        const neighborX = width - blendWidth + x;
                        const neighborIdx = (y * width + neighborX) * 4;

                        // Blend heights
                        const targetHeight = targetData[targetIdx];
                        const neighborHeight = neighborData[neighborIdx];
                        const blendedHeight = Math.round(neighborHeight * blendFactor + targetHeight * (1 - blendFactor));

                        // Apply blended height
                        targetData[targetIdx] = blendedHeight;
                        targetData[targetIdx + 1] = blendedHeight;
                        targetData[targetIdx + 2] = blendedHeight;
                    }
                }
                break;

            case 'right':
                // Blend right edge with neighbor's left edge
                for (let x = width - blendWidth; x < width; x++) {
                    for (let y = 0; y < height; y++) {
                        const blendFactor = (x - (width - blendWidth)) / blendWidth; // 0 at start of blend, 1 at edge

                        // Target pixel
                        const targetIdx = (y * width + x) * 4;

                        // Corresponding pixel in neighbor (from left edge)
                        const neighborX = blendWidth - (width - x);
                        const neighborIdx = (y * width + neighborX) * 4;

                        // Blend heights
                        const targetHeight = targetData[targetIdx];
                        const neighborHeight = neighborData[neighborIdx];
                        const blendedHeight = Math.round(neighborHeight * blendFactor + targetHeight * (1 - blendFactor));

                        // Apply blended height
                        targetData[targetIdx] = blendedHeight;
                        targetData[targetIdx + 1] = blendedHeight;
                        targetData[targetIdx + 2] = blendedHeight;
                    }
                }
                break;
        }
    }

    analyzeNeighborChunks(neighboringChunks) {
        // Analyze neighboring chunks to determine appropriate biome and features
        const biomeCounts = {};
        const featureCounts = {};
        let totalNeighbors = 0;

        // Count biomes and features from neighbors
        for (const [direction, neighbor] of Object.entries(neighboringChunks)) {
            if (!neighbor || !neighbor.heightmapData) continue;

            const biome = neighbor.heightmapData.biome;
            if (biome) {
                biomeCounts[biome] = (biomeCounts[biome] || 0) + 1;
                totalNeighbors++;
            }

            const features = neighbor.heightmapData.features;
            if (features && Array.isArray(features)) {
                for (const feature of features) {
                    featureCounts[feature] = (featureCounts[feature] || 0) + 1;
                }
            }
        }

        // Determine dominant biome (if any)
        let dominantBiome = null;
        let maxCount = 0;

        for (const [biome, count] of Object.entries(biomeCounts)) {
            if (count > maxCount) {
                maxCount = count;
                dominantBiome = biome;
            }
        }

        // Only consider it dominant if it appears in more than 1 neighbor
        if (maxCount <= 1 || maxCount < totalNeighbors / 2) {
            dominantBiome = null;
        }

        // Find common features (present in at least 2 neighbors)
        const commonFeatures = Object.entries(featureCounts)
            .filter(([_, count]) => count >= 2)
            .map(([feature, _]) => feature);

        return {
            dominantBiome,
            biomeCounts,
            commonFeatures,
            featureCounts,
            totalNeighbors
        };
    }
}