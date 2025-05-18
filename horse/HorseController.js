import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HorseModel } from './HorseModel.js';

export class HorseController {
    constructor(scene, camera, chunkManager) {
        this.scene = scene;
        this.camera = camera;
        this.chunkManager = chunkManager;

        // Horse properties
        this.model = null;
        this.horseModel = new HorseModel();
        this.position = new THREE.Vector3(0, 0, 0);
        this.speed = 0;
        this.maxSpeed = 20;
        this.acceleration = 0.2;
        this.deceleration = 0.1;
        this.rotationSpeed = 0.05;
        this.isJumping = false;
        this.jumpForce = 15;
        this.jumpHeight = 0;
        this.gravity = 0.5;
        this.velocity = new THREE.Vector3();
        this.height = 2.5; // Horse standing height from ground

        // Animation state
        this.animationState = {
            speed: 0,
            isJumping: false,
            direction: new THREE.Vector3(0, 0, 1)
        };

        // Controls
        this.keys = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            jump: false,
            gallop: false
        };

        // Camera offset from horse
        this.cameraOffset = new THREE.Vector3(0, 5, -10);
        this.cameraTarget = new THREE.Vector3();

        // Clock for animation timing
        this.clock = new THREE.Clock();

        // Initialize keyboard controls
        this.setupControls();
    }

    async loadModel() {
        try {
            // Load the horse model
            this.model = await this.horseModel.load();
            this.model.position.y = this.height;
            this.scene.add(this.model);
            return true;
        } catch (error) {
            console.error("Error loading horse model:", error);

            // Create a placeholder horse mesh as fallback
            const geometry = new THREE.BoxGeometry(2, 3, 4);
            const material = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
            this.model = new THREE.Mesh(geometry, material);
            this.model.castShadow = true;
            this.model.position.y = this.height;
            this.scene.add(this.model);

            return false;
        }
    }

    setupControls() {
        document.addEventListener('keydown', (event) => {
            switch(event.key.toLowerCase()) {
                case 'w': this.keys.forward = true; break;
                case 's': this.keys.backward = true; break;
                case 'a': this.keys.left = true; break;
                case 'd': this.keys.right = true; break;
                case ' ': this.keys.jump = true; break;
                case 'shift': this.keys.gallop = true; break;
            }
        });

        document.addEventListener('keyup', (event) => {
            switch(event.key.toLowerCase()) {
                case 'w': this.keys.forward = false; break;
                case 's': this.keys.backward = false; break;
                case 'a': this.keys.left = false; break;
                case 'd': this.keys.right = false; break;
                case ' ': this.keys.jump = false; break;
                case 'shift': this.keys.gallop = false; break;
            }
        });
    }

    update() {
        if (!this.model) return;

        const deltaTime = this.clock.getDelta();

        // Handle movement based on key presses
        this.handleMovement();

        // Handle jumping
        this.handleJumping();

        // Update horse position based on terrain height
        this.updateTerrainPosition();

        // Update camera position to follow horse
        this.updateCamera();

        // Update horse animation
        this.updateAnimation(deltaTime);
    }

    handleMovement() {
        // Calculate acceleration and deceleration
        if (this.keys.forward) {
            this.speed += this.keys.gallop ? this.acceleration * 2 : this.acceleration;
        } else if (this.keys.backward) {
            this.speed -= this.acceleration;
        } else {
            // Decelerate when no forward/backward keys are pressed
            if (this.speed > 0) {
                this.speed -= this.deceleration;
            } else if (this.speed < 0) {
                this.speed += this.deceleration;
            }

            // Stop completely when speed is very low
            if (Math.abs(this.speed) < this.deceleration) {
                this.speed = 0;
            }
        }

        // Clamp speed to max values
        const actualMaxSpeed = this.keys.gallop ? this.maxSpeed : this.maxSpeed / 2;
        this.speed = Math.max(-actualMaxSpeed/2, Math.min(actualMaxSpeed, this.speed));

        // Rotate the horse based on left/right keys
        if (this.keys.left) {
            this.model.rotation.y += this.rotationSpeed;
        }
        if (this.keys.right) {
            this.model.rotation.y -= this.rotationSpeed;
        }

        // Move the horse forward/backward based on its rotation and speed
        const moveX = Math.sin(this.model.rotation.y) * this.speed * 0.1;
        const moveZ = Math.cos(this.model.rotation.y) * this.speed * 0.1;

        this.model.position.x += moveX;
        this.model.position.z += moveZ;

        // Update position property for other systems to reference
        this.position.copy(this.model.position);

        // Update animation state
        this.animationState.speed = this.speed;
    }

    handleJumping() {
        if (this.keys.jump && !this.isJumping) {
            this.isJumping = true;
            this.velocity.y = this.jumpForce;
            this.animationState.isJumping = true;
        }

        if (this.isJumping) {
            // Apply gravity to velocity
            this.velocity.y -= this.gravity;

            // Update position based on velocity
            this.model.position.y += this.velocity.y * 0.1;

            // Check if landed
            const terrainHeight = this.chunkManager.getTerrainHeightAt(this.model.position.x, this.model.position.z);
            if (this.model.position.y <= terrainHeight + this.height) {
                this.model.position.y = terrainHeight + this.height;
                this.isJumping = false;
                this.velocity.y = 0;
                this.animationState.isJumping = false;
            }
        }
    }

    updateTerrainPosition() {
        if (!this.isJumping) {
            // Get the height of the terrain at the horse's position
            const terrainHeight = this.chunkManager.getTerrainHeightAt(this.model.position.x, this.model.position.z);

            // Smoothly adjust height to terrain
            const targetY = terrainHeight + this.height;
            this.model.position.y += (targetY - this.model.position.y) * 0.1;
        }
    }

    updateCamera() {
        // Calculate camera position based on horse position and rotation
        const cameraOffsetRotated = new THREE.Vector3(
            this.cameraOffset.x * Math.cos(this.model.rotation.y) - this.cameraOffset.z * Math.sin(this.model.rotation.y),
            this.cameraOffset.y,
            this.cameraOffset.x * Math.sin(this.model.rotation.y) + this.cameraOffset.z * Math.cos(this.model.rotation.y)
        );

        // Set camera position
        this.camera.position.x = this.model.position.x + cameraOffsetRotated.x;
        this.camera.position.y = this.model.position.y + cameraOffsetRotated.y;
        this.camera.position.z = this.model.position.z + cameraOffsetRotated.z;

        // Set camera target
        this.cameraTarget.set(
            this.model.position.x,
            this.model.position.y + 2, // Look slightly above the horse
            this.model.position.z
        );

        this.camera.lookAt(this.cameraTarget);
    }

    updateAnimation(deltaTime) {
        // Update horse animation based on current state
        if (this.horseModel) {
            this.horseModel.setAnimation(this.animationState);
            this.horseModel.update(deltaTime);
        }
    }
}