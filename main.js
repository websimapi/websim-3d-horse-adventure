import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createNoise2D } from 'simplex-noise';

import { TerrainManager } from './terrain/TerrainManager.js';
import { HorseController } from './horse/HorseController.js';
import { WorldChunkManager } from './terrain/WorldChunkManager.js';
import { AudioManager } from './audio/AudioManager.js';
import { UIManager } from './ui/UIManager.js';
import { DebugInterface } from './ui/DebugInterface.js';
import { TerrainTestUI } from './terrain/TerrainTestUI.js';

class Game {
    constructor() {
        // Initialize game systems
        this.initialize();
    }

    async initialize() {
        try {
            console.log("Initializing game...");
            
            // Set up scene
            this.scene = new THREE.Scene();
            this.scene.background = new THREE.Color(0x87CEEB); // Sky blue background
            
            // Add fog for distance fading
            this.scene.fog = new THREE.FogExp2(0x87CEEB, 0.002);

            // Set up camera
            this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 10000);
            this.camera.position.set(0, 10, 20);

            // Set up renderer
            this.renderer = new THREE.WebGLRenderer({ antialias: true });
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            document.getElementById('game-canvas').appendChild(this.renderer.domElement);

            // Set up lighting
            this.setupLighting();
            
            // Initialize UI manager
            this.uiManager = new UIManager();
            
            // Initialize audio manager
            this.audioManager = new AudioManager();

            console.log("Initializing terrain manager...");
            // Initialize terrain manager with enhanced generation capabilities
            this.terrainManager = new TerrainManager(this.scene);
            
            // Setup feature visibility toggle
            this.setupFeatureVisibilityToggle();
            
            console.log("Initializing chunk manager...");
            // Initialize chunk manager
            this.chunkManager = new WorldChunkManager(this.scene, this.terrainManager);
            await this.chunkManager.initialize();

            console.log("Loading horse model...");
            // Load the horse model
            this.horseController = new HorseController(this.scene, this.camera, this.chunkManager);
            await this.horseController.loadModel();

            // Set up controls and event listeners
            this.setupEventListeners();
            
            // Set up debug interface
            this.debugInterface = new DebugInterface(this);
            
            // Set up terrain test UI
            this.terrainTestUI = new TerrainTestUI(this.terrainManager);
            this.terrainTestUI.initialize();

            // Hide loading screen
            document.getElementById('loading').style.display = 'none';

            console.log("Game initialization complete.");
            // Start the animation loop
            this.animate();
        } catch (error) {
            console.error("Error initializing game:", error);
            document.getElementById('loading').innerText = "Error loading game. Please refresh the page.";
        }
    }
    
    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(ambientLight);

        // Directional light (sun)
        const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
        directionalLight.position.set(100, 300, 100);
        directionalLight.castShadow = true;
        
        // Configure shadow settings
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.5;
        directionalLight.shadow.camera.far = 500;
        directionalLight.shadow.camera.left = -200;
        directionalLight.shadow.camera.right = 200;
        directionalLight.shadow.camera.top = 200;
        directionalLight.shadow.camera.bottom = -200;
        
        this.scene.add(directionalLight);
        
        // Add a hemisphere light for better outdoor lighting
        const hemisphereLight = new THREE.HemisphereLight(0x87CEEB, 0x567d46, 0.6);
        this.scene.add(hemisphereLight);
    }
    
    setupEventListeners() {
        // Handle window resize
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            
            // Resize terrain test UI if active
            if (this.terrainTestUI) {
                this.terrainTestUI.resizePreview();
            }
        });
        
        // Add fullscreen toggle on click (optional)
        document.addEventListener('dblclick', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(err => {
                    console.log(`Error attempting to enable fullscreen: ${err.message}`);
                });
            } else {
                if (document.exitFullscreen) {
                    document.exitFullscreen();
                }
            }
        });
    }
    
    setupFeatureVisibilityToggle() {
        // Create a button to toggle terrain features visibility
        const toggleButton = document.createElement('button');
        toggleButton.id = 'terrain-features-toggle';
        toggleButton.textContent = 'Show Terrain Features';
        toggleButton.style.position = 'absolute';
        toggleButton.style.top = '50px';
        toggleButton.style.right = '10px';
        toggleButton.style.padding = '5px 10px';
        toggleButton.style.backgroundColor = '#333';
        toggleButton.style.color = 'white';
        toggleButton.style.border = 'none';
        toggleButton.style.borderRadius = '4px';
        toggleButton.style.cursor = 'pointer';
        toggleButton.style.zIndex = '100';
        document.body.appendChild(toggleButton);
        
        // Create a container for feature markers
        this.featureMarkers = new THREE.Group();
        this.scene.add(this.featureMarkers);
        this.showFeatures = false;
        
        // Add event listener
        toggleButton.addEventListener('click', () => {
            this.showFeatures = !this.showFeatures;
            toggleButton.textContent = this.showFeatures ? 'Hide Terrain Features' : 'Show Terrain Features';
            this.updateFeatureMarkers();
        });
    }
    
    updateFeatureMarkers() {
        // Clear existing markers
        while (this.featureMarkers.children.length > 0) {
            const marker = this.featureMarkers.children[0];
            this.featureMarkers.remove(marker);
            if (marker.geometry) marker.geometry.dispose();
            if (marker.material) marker.material.dispose();
        }
        
        if (!this.showFeatures) return;
        
        // Get all loaded chunks
        for (const [chunkKey, chunkData] of this.chunkManager.loadedChunks.entries()) {
            if (!chunkData.heightmapData || !chunkData.heightmapData.features) continue;
            
            const features = chunkData.heightmapData.features;
            const chunkX = chunkData.chunkX;
            const chunkZ = chunkData.chunkZ;
            
            // Calculate chunk center position
            const centerX = chunkX * this.chunkManager.chunkSize + this.chunkManager.chunkSize / 2;
            const centerZ = chunkZ * this.chunkManager.chunkSize + this.chunkManager.chunkSize / 2;
            
            // Find the height at the center
            const centerY = this.chunkManager.getTerrainHeightAt(centerX, centerZ) + 10; // 10 units above terrain
            
            // Create a text sprite for the chunk's features
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 128;
            const context = canvas.getContext('2d');
            
            // Draw background
            context.fillStyle = 'rgba(0, 0, 0, 0.7)';
            context.fillRect(0, 0, canvas.width, canvas.height);
            
            // Draw border
            context.strokeStyle = 'white';
            context.lineWidth = 2;
            context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
            
            // Draw chunk info
            context.fillStyle = 'white';
            context.font = '16px Arial';
            context.fillText(`Chunk [${chunkX}, ${chunkZ}]`, 10, 20);
            context.fillText(`Biome: ${chunkData.heightmapData.biome || 'Unknown'}`, 10, 40);
            
            // Draw features
            context.fillText('Features:', 10, 60);
            let y = 80;
            for (let i = 0; i < features.length && i < 3; i++) {
                context.fillText(`• ${features[i]}`, 20, y);
                y += 20;
            }
            
            // Create texture from canvas
            const texture = new THREE.CanvasTexture(canvas);
            
            // Create sprite material
            const material = new THREE.SpriteMaterial({ map: texture });
            
            // Create sprite
            const sprite = new THREE.Sprite(material);
            sprite.scale.set(25, 12.5, 1);
            sprite.position.set(centerX, centerY, centerZ);
            
            // Add to feature markers group
            this.featureMarkers.add(sprite);
        }
    }

    animate() {
        requestAnimationFrame(this.animate.bind(this));

        // Update horse controller
        if (this.horseController) {
            this.horseController.update();
            
            // Update audio based on horse state
            if (this.audioManager) {
                this.audioManager.update({
                    speed: this.horseController.speed,
                    isJumping: this.horseController.isJumping
                });
            }
            
            // Get current terrain information
            let biome = 'Plains';
            let terrainHeight = 0;
            let terrainFeatures = [];
            let traversability = 'moderate';
            
            if (this.chunkManager) {
                // Get terrain height
                terrainHeight = this.chunkManager.getTerrainHeightAt(
                    this.horseController.position.x,
                    this.horseController.position.z
                );
                
                // Get biome information from chunk
                const { chunkX, chunkZ } = this.chunkManager.getPositionChunkIndices(this.horseController.position);
                const chunkKey = this.chunkManager.getChunkKeyFromIndices(chunkX, chunkZ);
                const chunk = this.chunkManager.loadedChunks.get(chunkKey);
                
                if (chunk && chunk.heightmapData) {
                    // Get biome information
                    if (chunk.heightmapData.biome) {
                        biome = chunk.heightmapData.biome;
                    } else {
                        // Determine biome based on height if not available from heightmap
                        const normalizedHeight = terrainHeight / this.terrainManager.terrainMaxHeight;
                        
                        if (normalizedHeight < 0.1) biome = 'Ocean';
                        else if (normalizedHeight < 0.15) biome = 'Beach';
                        else if (normalizedHeight < 0.3) biome = 'Plains';
                        else if (normalizedHeight < 0.5) biome = 'Forest';
                        else if (normalizedHeight < 0.7) biome = 'Hills';
                        else if (normalizedHeight < 0.85) biome = 'Mountains';
                        else biome = 'Snow';
                    }
                    
                    // Get terrain features
                    if (chunk.heightmapData.features) {
                        terrainFeatures = chunk.heightmapData.features;
                    }
                    
                    // Get traversability
                    if (chunk.heightmapData.traversability) {
                        traversability = chunk.heightmapData.traversability;
                    }
                }
            }
            
            // Update UI
            if (this.uiManager) {
                this.uiManager.update({
                    speed: this.horseController.speed,
                    biome: biome,
                    height: terrainHeight,
                    features: terrainFeatures,
                    traversability: traversability
                });
            }
        }

        // Update chunk manager
        if (this.chunkManager && this.horseController) {
            this.chunkManager.update(this.horseController.position);
            
            // Update feature markers if enabled
            if (this.showFeatures) {
                // Only update markers occasionally for performance
                if (Math.random() < 0.01) { // ~1% chance each frame
                    this.updateFeatureMarkers();
                }
            }
        }
        
        // Update debug interface
        if (this.debugInterface) {
            this.debugInterface.update();
        }

        // Render scene
        this.renderer.render(this.scene, this.camera);
    }
}

// Start the game when the DOM is loaded
window.addEventListener('DOMContentLoaded', () => {
    window.game = new Game();
});