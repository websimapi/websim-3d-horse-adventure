import * as THREE from 'three';

export class HorseModel {
    constructor() {
        this.group = new THREE.Group();
        this.animations = {};
        this.mixer = null;
        
        // Track animation bones/joints
        this.skeleton = {
            body: null,
            head: null,
            neck: null,
            legs: {
                frontLeft: { upper: null, lower: null, hoof: null },
                frontRight: { upper: null, lower: null, hoof: null },
                backLeft: { upper: null, lower: null, hoof: null },
                backRight: { upper: null, lower: null, hoof: null }
            },
            tail: null
        };
        
        // Animation state
        this.animationState = {
            running: false,
            jumping: false,
            speed: 0
        };
    }
    
    async load() {
        // Load the horse texture
        const textureLoader = new THREE.TextureLoader();
        const texture = await new Promise((resolve) => {
            textureLoader.load('assets/horse_texture.png', resolve);
        });
        
        // Create materials
        const horseMaterial = new THREE.MeshStandardMaterial({
            map: texture,
            roughness: 0.8,
            metalness: 0.2
        });
        
        // Create the horse model using primitive shapes
        this.createHorseModel(horseMaterial);
        
        // Set up animations
        this.setupAnimations();
        
        return this.group;
    }
    
    createHorseModel(material) {
        // Create the main body
        const bodyGeometry = new THREE.CapsuleGeometry(1, 2.5, 8, 16);
        bodyGeometry.rotateZ(Math.PI / 2); // Rotate to align with z-axis for forward movement
        this.skeleton.body = new THREE.Mesh(bodyGeometry, material);
        this.skeleton.body.castShadow = true;
        this.skeleton.body.position.y = 2.5; // Height off the ground
        this.group.add(this.skeleton.body);
        
        // Create the neck
        const neckGeometry = new THREE.CylinderGeometry(0.4, 0.6, 1.2, 8);
        this.skeleton.neck = new THREE.Mesh(neckGeometry, material);
        this.skeleton.neck.castShadow = true;
        this.skeleton.neck.position.set(1.4, 0.8, 0);
        this.skeleton.neck.rotation.z = Math.PI / 4; // Angle the neck up
        this.skeleton.body.add(this.skeleton.neck);
        
        // Create the head
        const headGeometry = new THREE.ConeGeometry(0.4, 1.2, 8);
        headGeometry.rotateZ(Math.PI / 2); // Align with neck
        this.skeleton.head = new THREE.Mesh(headGeometry, material);
        this.skeleton.head.castShadow = true;
        this.skeleton.head.position.set(0.7, 0.5, 0);
        this.skeleton.head.rotation.z = -Math.PI / 6; // Angle the head down slightly
        this.skeleton.neck.add(this.skeleton.head);
        
        // Create the legs
        this.createLeg('frontLeft', 0.8, 0.7, 0.6, material);
        this.createLeg('frontRight', 0.8, 0.7, -0.6, material);
        this.createLeg('backLeft', -0.8, 0.7, 0.6, material);
        this.createLeg('backRight', -0.8, 0.7, -0.6, material);
        
        // Create the tail
        const tailGeometry = new THREE.CylinderGeometry(0.2, 0.1, 1.5, 8);
        this.skeleton.tail = new THREE.Mesh(tailGeometry, material);
        this.skeleton.tail.castShadow = true;
        this.skeleton.tail.position.set(-1.5, 0.2, 0);
        this.skeleton.tail.rotation.z = -Math.PI / 4; // Angle the tail down and back
        this.skeleton.body.add(this.skeleton.tail);
    }
    
    createLeg(legName, x, y, z, material) {
        // Upper leg
        const upperLegGeometry = new THREE.CylinderGeometry(0.25, 0.2, 1.2, 8);
        const upperLeg = new THREE.Mesh(upperLegGeometry, material);
        upperLeg.castShadow = true;
        upperLeg.position.set(x, -y, z);
        this.skeleton.body.add(upperLeg);
        this.skeleton.legs[legName].upper = upperLeg;
        
        // Lower leg
        const lowerLegGeometry = new THREE.CylinderGeometry(0.18, 0.15, 1.0, 8);
        const lowerLeg = new THREE.Mesh(lowerLegGeometry, material);
        lowerLeg.castShadow = true;
        lowerLeg.position.set(0, -0.6, 0); // Position relative to upper leg
        upperLeg.add(lowerLeg);
        this.skeleton.legs[legName].lower = lowerLeg;
        
        // Hoof
        const hoofGeometry = new THREE.CylinderGeometry(0.15, 0.2, 0.3, 8);
        const hoof = new THREE.Mesh(hoofGeometry, material);
        hoof.castShadow = true;
        hoof.position.set(0, -0.6, 0); // Position relative to lower leg
        lowerLeg.add(hoof);
        this.skeleton.legs[legName].hoof = hoof;
    }
    
    setupAnimations() {
        // Create an animation mixer
        this.mixer = new THREE.AnimationMixer(this.group);
        
        // Idle animation
        const idleKF = this.createIdleAnimation();
        this.animations.idle = this.mixer.clipAction(idleKF);
        
        // Walk animation
        const walkKF = this.createWalkAnimation();
        this.animations.walk = this.mixer.clipAction(walkKF);
        this.animations.walk.setDuration(1.6); // Slower walk
        
        // Trot animation
        const trotKF = this.createTrotAnimation();
        this.animations.trot = this.mixer.clipAction(trotKF);
        this.animations.trot.setDuration(0.8); // Medium speed
        
        // Gallop animation
        const gallopKF = this.createGallopAnimation();
        this.animations.gallop = this.mixer.clipAction(gallopKF);
        this.animations.gallop.setDuration(0.4); // Fast
        
        // Jump animation
        const jumpKF = this.createJumpAnimation();
        this.animations.jump = this.mixer.clipAction(jumpKF);
        this.animations.jump.setLoop(THREE.LoopOnce);
        this.animations.jump.clampWhenFinished = true;
    }
    
    createIdleAnimation() {
        // Create a simple idle animation with subtle movements
        const times = [0, 1, 2, 3]; // 3-second animation
        
        // Body bob
        const bodyPos = new THREE.VectorKeyframeTrack(
            '.body.position.y',
            times,
            [2.5, 2.55, 2.5, 2.5]
        );
        
        // Head movement
        const headRotZ = new THREE.NumberKeyframeTrack(
            '.head.rotation.z',
            times,
            [-Math.PI/6, -Math.PI/5, -Math.PI/6, -Math.PI/6]
        );
        
        // Tail sway
        const tailRotX = new THREE.NumberKeyframeTrack(
            '.tail.rotation.x',
            times,
            [0, 0.1, -0.1, 0]
        );
        
        // Create animation clip
        return new THREE.AnimationClip('idle', 3, [bodyPos, headRotZ, tailRotX]);
    }
    
    createWalkAnimation() {
        // Walking animation with leg movement
        const times = [0, 0.4, 0.8, 1.2, 1.6]; // 1.6-second animation
        
        // Leg animations - opposite legs move together
        const tracks = [];
        
        // Front left and back right legs move together
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontLeft.upper.rotation.x',
            times,
            [0, 0.4, 0, -0.4, 0]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backRight.upper.rotation.x',
            times,
            [0, -0.4, 0, 0.4, 0]
        ));
        
        // Front right and back left legs move together, opposite to the other pair
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontRight.upper.rotation.x',
            times,
            [0, -0.4, 0, 0.4, 0]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backLeft.upper.rotation.x',
            times,
            [0, 0.4, 0, -0.4, 0]
        ));
        
        // Create animation clip
        return new THREE.AnimationClip('walk', 1.6, tracks);
    }
    
    createTrotAnimation() {
        // Trotting animation - similar to walk but faster and more pronounced
        const times = [0, 0.2, 0.4, 0.6, 0.8]; // 0.8-second animation
        
        // Leg animations with more exaggerated movements
        const tracks = [];
        
        // Front left and back right legs move together
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontLeft.upper.rotation.x',
            times,
            [0, 0.7, 0, -0.7, 0]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backRight.upper.rotation.x',
            times,
            [0, -0.7, 0, 0.7, 0]
        ));
        
        // Front right and back left legs move together, opposite to the other pair
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontRight.upper.rotation.x',
            times,
            [0, -0.7, 0, 0.7, 0]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backLeft.upper.rotation.x',
            times,
            [0, 0.7, 0, -0.7, 0]
        ));
        
        // Add some body movement
        tracks.push(new THREE.VectorKeyframeTrack(
            '.body.position.y',
            times,
            [2.5, 2.7, 2.5, 2.7, 2.5]
        ));
        
        // Create animation clip
        return new THREE.AnimationClip('trot', 0.8, tracks);
    }
    
    createGallopAnimation() {
        // Galloping animation - fast and with a pattern where all legs are sometimes off the ground
        const times = [0, 0.1, 0.2, 0.3, 0.4]; // 0.4-second animation
        
        const tracks = [];
        
        // Front legs - move back then forward
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontLeft.upper.rotation.x',
            times,
            [0.8, 0.4, -0.4, -0.8, 0.8]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.frontRight.upper.rotation.x',
            times,
            [0.8, 0.4, -0.4, -0.8, 0.8]
        ));
        
        // Back legs - push off then return
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backLeft.upper.rotation.x',
            times,
            [-0.8, 1.0, 0.8, 0.4, -0.8]
        ));
        tracks.push(new THREE.NumberKeyframeTrack(
            '.legs.backRight.upper.rotation.x',
            times,
            [-0.8, 1.0, 0.8, 0.4, -0.8]
        ));
        
        // Body movement - up and down for the gallop
        tracks.push(new THREE.VectorKeyframeTrack(
            '.body.position.y',
            times,
            [2.5, 2.9, 2.7, 2.8, 2.5]
        ));
        
        // Create animation clip
        return new THREE.AnimationClip('gallop', 0.4, tracks);
    }
    
    createJumpAnimation() {
        // Jumping animation
        const times = [0, 0.3, 0.6, 0.9, 1.2]; // 1.2-second animation
        
        const tracks = [];
        
        // Body movement - up then down
        tracks.push(new THREE.VectorKeyframeTrack(
            '.body.position.y',
            times,
            [2.5, 4.0, 5.0, 4.0, 2.5]
        ));
        
        // Legs tucking up during jump
        const legNames = ['frontLeft', 'frontRight', 'backLeft', 'backRight'];
        for (const leg of legNames) {
            tracks.push(new THREE.NumberKeyframeTrack(
                `.legs.${leg}.upper.rotation.x`,
                times,
                [0, 0.8, 1.0, 0.8, 0]
            ));
        }
        
        // Head tilts up then levels out
        tracks.push(new THREE.NumberKeyframeTrack(
            '.head.rotation.z',
            times,
            [-Math.PI/6, -Math.PI/12, 0, -Math.PI/12, -Math.PI/6]
        ));
        
        // Create animation clip
        return new THREE.AnimationClip('jump', 1.2, tracks);
    }
    
    playAnimation(name) {
        if (this.animations[name]) {
            // Fade out current animation
            if (this.currentAnimation) {
                this.currentAnimation.fadeOut(0.2);
            }
            
            // Play new animation
            this.animations[name].reset().fadeIn(0.2).play();
            this.currentAnimation = this.animations[name];
            
            return true;
        }
        return false;
    }
    
    update(deltaTime) {
        // Update the animation mixer
        if (this.mixer) {
            this.mixer.update(deltaTime);
        }
    }
    
    setAnimation(state) {
        // Set the horse animation based on state
        if (state.isJumping) {
            this.playAnimation('jump');
        } else if (Math.abs(state.speed) > 15) {
            this.playAnimation('gallop');
        } else if (Math.abs(state.speed) > 8) {
            this.playAnimation('trot');
        } else if (Math.abs(state.speed) > 1) {
            this.playAnimation('walk');
        } else {
            this.playAnimation('idle');
        }
    }
}