import * as THREE from 'three';

export class WorldChunkManager {
    constructor(scene, terrainManager) {
        this.scene = scene;
        this.terrainManager = terrainManager;

        // Chunk management settings
        this.chunkSize = this.terrainManager.terrainSize;
        this.viewDistance = 3; // Number of chunks visible in each direction
        this.loadDistance = this.viewDistance + 1; // Add buffer for preloading

        // Map of loaded chunks with key format 'x,z'
        this.loadedChunks = new Map();

        // Player's current chunk coordinates
        this.currentChunkX = 0;
        this.currentChunkZ = 0;

        // Queue for chunks to be generated
        this.chunkGenerationQueue = [];
        this.isProcessingQueue = false;

        // Cache for terrain data to avoid regenerating
        this.terrainDataCache = new Map();

        // Debug mode for visualizing chunk boundaries
        this.debugMode = false;
        this.chunkMarkers = new Map();
    }

    async initialize() {
        // Generate initial chunks around the starting position
        await this.updateChunks(new THREE.Vector3(0, 0, 0));
    }

    getChunkKeyFromPosition(x, z) {
        const chunkX = Math.floor(x / this.chunkSize);
        const chunkZ = Math.floor(z / this.chunkSize);
        return `${chunkX},${chunkZ}`;
    }

    getChunkKeyFromIndices(chunkX, chunkZ) {
        return `${chunkX},${chunkZ}`;
    }

    getPositionChunkIndices(position) {
        const chunkX = Math.floor(position.x / this.chunkSize);
        const chunkZ = Math.floor(position.z / this.chunkSize);
        return { chunkX, chunkZ };
    }

    async updateChunks(playerPosition) {
        // Calculate player's current chunk
        const { chunkX, chunkZ } = this.getPositionChunkIndices(playerPosition);

        // If player hasn't moved to a new chunk, no need to update
        if (chunkX === this.currentChunkX && chunkZ === this.currentChunkZ) {
            return;
        }

        // Update current chunk
        this.currentChunkX = chunkX;
        this.currentChunkZ = chunkZ;

        // Clear the chunk generation queue
        this.chunkGenerationQueue = [];

        // Determine which chunks should be loaded
        const chunksToLoad = [];
        for (let x = chunkX - this.loadDistance; x <= chunkX + this.loadDistance; x++) {
            for (let z = chunkZ - this.loadDistance; z <= chunkZ + this.loadDistance; z++) {
                const chunkKey = this.getChunkKeyFromIndices(x, z);

                // If chunk is not already loaded, add it to the load queue
                if (!this.loadedChunks.has(chunkKey)) {
                    // Calculate distance from player chunk for prioritization
                    const distanceSquared = (x - chunkX) ** 2 + (z - chunkZ) ** 2;
                    chunksToLoad.push({ chunkX: x, chunkZ: z, distanceSquared });
                }
            }
        }

        // Sort chunks by distance to load nearest chunks first
        chunksToLoad.sort((a, b) => a.distanceSquared - b.distanceSquared);

        // Add chunks to generation queue
        this.chunkGenerationQueue.push(...chunksToLoad);

        // Process queue if not already processing
        if (!this.isProcessingQueue) {
            await this.processChunkQueue();
        }

        // Unload distant chunks
        this.unloadDistantChunks(chunkX, chunkZ);
    }

    async processChunkQueue() {
        if (this.chunkGenerationQueue.length === 0) {
            this.isProcessingQueue = false;
            return;
        }

        this.isProcessingQueue = true;

        // Process up to 3 chunks at once for better performance
        const chunksToProcess = this.chunkGenerationQueue.splice(0, 3);
        await Promise.all(chunksToProcess.map(chunk => this.loadChunk(chunk.chunkX, chunk.chunkZ)));

        // Continue processing the queue
        setTimeout(() => this.processChunkQueue(), 50); // Small timeout to prevent blocking
    }

    async loadChunk(chunkX, chunkZ) {
        const chunkKey = this.getChunkKeyFromIndices(chunkX, chunkZ);

        // Check if chunk is already loaded
        if (this.loadedChunks.has(chunkKey)) {
            return;
        }

        try {
            // Get neighboring chunks for context
            const neighboringChunks = this.getNeighboringChunks(chunkX, chunkZ);

            // Check if we already have terrain data for this chunk in the cache
            let heightmapData;
            if (this.terrainDataCache.has(chunkKey)) {
                heightmapData = this.terrainDataCache.get(chunkKey);
            } else {
                // Generate heightmap data for this chunk considering neighbors
                heightmapData = await this.terrainManager.generateHeightmapForChunk(
                    chunkX,
                    chunkZ,
                    neighboringChunks
                );

                // Store in cache for future use
                if (heightmapData) {
                    this.terrainDataCache.set(chunkKey, heightmapData);
                }
            }

            // Generate the terrain mesh for this chunk
            const chunkMesh = await this.terrainManager.generateTerrainMesh(chunkX, chunkZ, heightmapData);

            // Store the chunk data
            this.loadedChunks.set(chunkKey, {
                mesh: chunkMesh,
                chunkX,
                chunkZ,
                heightmapData
            });

            // Add debug marker if in debug mode
            if (this.debugMode) {
                this.addChunkMarker(chunkX, chunkZ);
            }

        } catch (error) {
            console.error(`Error loading chunk at ${chunkX}, ${chunkZ}:`, error);
        }
    }

    unloadDistantChunks(playerChunkX, playerChunkZ) {
        // Calculate maximum squared distance for loaded chunks
        const maxDistanceSquared = (this.loadDistance + 1) ** 2;

        // Check each loaded chunk
        for (const [chunkKey, chunkData] of this.loadedChunks.entries()) {
            const distanceSquared = (
                (chunkData.chunkX - playerChunkX) ** 2 +
                (chunkData.chunkZ - playerChunkZ) ** 2
            );

            // If chunk is too far away, unload it
            if (distanceSquared > maxDistanceSquared) {
                // Remove mesh from scene
                this.scene.remove(chunkData.mesh);

                // Dispose of geometry and textures to free memory
                chunkData.mesh.geometry.dispose();

                // Remove from loaded chunks
                this.loadedChunks.delete(chunkKey);

                // Remove debug marker if in debug mode
                if (this.debugMode && this.chunkMarkers.has(chunkKey)) {
                    this.scene.remove(this.chunkMarkers.get(chunkKey));
                    this.chunkMarkers.delete(chunkKey);
                }
            }
        }
    }

    getNeighboringChunks(chunkX, chunkZ) {
        // Get data about the surrounding chunks
        const neighbors = {};

        // Define all 8 directions
        const directions = [
            { dx: -1, dz: -1, name: 'northwest' },
            { dx: 0, dz: -1, name: 'north' },
            { dx: 1, dz: -1, name: 'northeast' },
            { dx: -1, dz: 0, name: 'west' },
            { dx: 1, dz: 0, name: 'east' },
            { dx: -1, dz: 1, name: 'southwest' },
            { dx: 0, dz: 1, name: 'south' },
            { dx: 1, dz: 1, name: 'southeast' }
        ];

        // Get data for each direction
        for (const direction of directions) {
            const neighborX = chunkX + direction.dx;
            const neighborZ = chunkZ + direction.dz;
            const neighborKey = this.getChunkKeyFromIndices(neighborX, neighborZ);

            if (this.loadedChunks.has(neighborKey)) {
                // If the neighbor is loaded, use its data
                const chunkData = this.loadedChunks.get(neighborKey);
                neighbors[direction.name] = {
                    chunkX: neighborX,
                    chunkZ: neighborZ,
                    heightmapData: chunkData.heightmapData
                };
            } else if (this.terrainDataCache.has(neighborKey)) {
                // If we have cached terrain data but the chunk isn't loaded
                const terrainData = this.terrainDataCache.get(neighborKey);
                neighbors[direction.name] = {
                    chunkX: neighborX,
                    chunkZ: neighborZ,
                    heightmapData: terrainData
                };
            } else {
                // If the neighbor is not loaded or cached, just store its coordinates
                neighbors[direction.name] = {
                    chunkX: neighborX,
                    chunkZ: neighborZ,
                    heightmapData: null
                };
            }
        }

        return neighbors;
    }

    getTerrainHeightAt(x, z) {
        // First, determine which chunk contains this position
        const chunkX = Math.floor(x / this.chunkSize);
        const chunkZ = Math.floor(z / this.chunkSize);
        const chunkKey = this.getChunkKeyFromIndices(chunkX, chunkZ);

        // If the chunk isn't loaded, use a default height
        if (!this.loadedChunks.has(chunkKey)) {
            // For positions outside loaded chunks, estimate height using noise
            return this.terrainManager.generateTerrainHeight(x, z);
        }

        // Get the chunk data
        const chunkData = this.loadedChunks.get(chunkKey);

        // Calculate the local position within the chunk
        const localX = x - chunkX * this.chunkSize;
        const localZ = z - chunkZ * this.chunkSize;

        // Convert to normalized coordinates (0 to 1)
        const normalizedX = (localX + this.chunkSize / 2) / this.chunkSize;
        const normalizedZ = (localZ + this.chunkSize / 2) / this.chunkSize;

        // Get the terrain mesh
        const terrainMesh = chunkData.mesh;

        // If we have heightmap data with pre-computed height values, use them
        if (chunkData.heightmapData && chunkData.heightmapData.heightValues) {
            // Convert normalized coordinates to grid coordinates
            const gridSize = this.terrainManager.terrainResolution;
            const gridX = Math.floor(normalizedX * (gridSize - 1));
            const gridZ = Math.floor(normalizedZ * (gridSize - 1));

            // Ensure coordinates are within bounds
            const x1 = Math.max(0, Math.min(gridSize - 1, gridX));
            const z1 = Math.max(0, Math.min(gridSize - 1, gridZ));
            const x2 = Math.min(gridSize - 1, x1 + 1);
            const z2 = Math.min(gridSize - 1, z1 + 1);

            // Get heights at the four corners of the grid cell for bilinear interpolation
            const idx00 = z1 * gridSize + x1;
            const idx10 = z1 * gridSize + x2;
            const idx01 = z2 * gridSize + x1;
            const idx11 = z2 * gridSize + x2;

            const heightValues = chunkData.heightmapData.heightValues;
            const h00 = heightValues[idx00] * this.terrainManager.terrainMaxHeight;
            const h10 = heightValues[idx10] * this.terrainManager.terrainMaxHeight;
            const h01 = heightValues[idx01] * this.terrainManager.terrainMaxHeight;
            const h11 = heightValues[idx11] * this.terrainManager.terrainMaxHeight;

            // Interpolation factors
            const fx = normalizedX * (gridSize - 1) - x1;
            const fz = normalizedZ * (gridSize - 1) - z1;

            // Bilinear interpolation
            const h0 = h00 * (1 - fx) + h10 * fx;
            const h1 = h01 * (1 - fx) + h11 * fx;
            const height = h0 * (1 - fz) + h1 * fz;

            return height;
        } else if (chunkData.heightmapData && chunkData.heightmapData.data) {
            // Use image data if available
            const heightmapData = chunkData.heightmapData;
            const heightmapX = Math.floor(normalizedX * heightmapData.width);
            const heightmapZ = Math.floor(normalizedZ * heightmapData.height);

            // Ensure coordinates are within bounds
            const x = Math.max(0, Math.min(heightmapData.width - 1, heightmapX));
            const z = Math.max(0, Math.min(heightmapData.height - 1, heightmapZ));

            // Get height from heightmap
            const heightmapIndex = (z * heightmapData.width + x) * 4;
            return (heightmapData.data[heightmapIndex] / 255) * this.terrainManager.terrainMaxHeight;
        }

        // For procedural terrain, sample directly from the mesh geometry
        // Convert normalized coordinates to positions in the grid
        const gridSize = this.terrainManager.terrainResolution;
        const gridX = Math.floor(normalizedX * (gridSize - 1));
        const gridZ = Math.floor(normalizedZ * (gridSize - 1));

        // Ensure coordinates are within bounds
        const x1 = Math.max(0, Math.min(gridSize - 1, gridX));
        const z1 = Math.max(0, Math.min(gridSize - 1, gridZ));
        const x2 = Math.min(gridSize - 1, x1 + 1);
        const z2 = Math.min(gridSize - 1, z1 + 1);

        // Calculate positions in the vertices array
        const positions = terrainMesh.geometry.attributes.position.array;

        // Get heights at the four corners of the grid cell
        const height00 = this.getHeightFromGeometry(positions, x1, z1, gridSize);
        const height10 = this.getHeightFromGeometry(positions, x2, z1, gridSize);
        const height01 = this.getHeightFromGeometry(positions, x1, z2, gridSize);
        const height11 = this.getHeightFromGeometry(positions, x2, z2, gridSize);

        // Interpolation factors
        const fx = normalizedX * (gridSize - 1) - x1;
        const fz = normalizedZ * (gridSize - 1) - z1;

        // Bilinear interpolation
        const height0 = height00 * (1 - fx) + height10 * fx;
        const height1 = height01 * (1 - fx) + height11 * fx;
        const height = height0 * (1 - fz) + height1 * fz;

        return height;
    }

    getHeightFromGeometry(positions, x, z, gridSize) {
        // Calculate the index in the position array
        // For a plane geometry, indices are arranged in a grid
        const index = (z * gridSize + x) * 3 + 1; // +1 to get the Y component (height)
        return positions[index];
    }

    update(playerPosition) {
        // Check if we need to update chunks based on player position
        this.updateChunks(playerPosition);
    }

    // Debug function to visualize chunk boundaries
    addChunkMarker(chunkX, chunkZ) {
        if (!this.debugMode) return;

        const chunkKey = this.getChunkKeyFromIndices(chunkX, chunkZ);

        // Create a wireframe cube to mark the chunk boundaries
        const geometry = new THREE.BoxGeometry(this.chunkSize, 10, this.chunkSize);
        const material = new THREE.MeshBasicMaterial({
            color: 0xff0000,
            wireframe: true,
            transparent: true,
            opacity: 0.3
        });

        const marker = new THREE.Mesh(geometry, material);
        marker.position.set(
            chunkX * this.chunkSize + this.chunkSize/2,
            5,
            chunkZ * this.chunkSize + this.chunkSize/2
        );

        this.scene.add(marker);
        this.chunkMarkers.set(chunkKey, marker);
    }

    // Enable/disable debug mode
    setDebugMode(enabled) {
        this.debugMode = enabled;

        if (enabled) {
            // Add markers for all loaded chunks
            for (const [chunkKey, chunkData] of this.loadedChunks.entries()) {
                this.addChunkMarker(chunkData.chunkX, chunkData.chunkZ);
            }
        } else {
            // Remove all markers
            for (const marker of this.chunkMarkers.values()) {
                this.scene.remove(marker);
            }
            this.chunkMarkers.clear();
        }
    }
}