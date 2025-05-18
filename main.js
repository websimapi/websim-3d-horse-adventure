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
            // Initialize terrain manager
            this.terrainManager = new TerrainManager(this.scene);
            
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
                
                if (chunk && chunk.heightmapData && chunk.heightmapData.biome) {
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
            }
            
            // Update UI
            if (this.uiManager) {
                this.uiManager.update({
                    speed: this.horseController.speed,
                    biome: biome,
                    height: terrainHeight
                });
            }
        }

        // Update chunk manager
        if (this.chunkManager && this.horseController) {
            this.chunkManager.update(this.horseController.position);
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