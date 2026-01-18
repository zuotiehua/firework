// Global Variables
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let width, height;
let particles = [];
let fireworks = [];
let currentFwType = 'sphere';
let lastTime = 0;
let isFullscreen = false;
let audioContext = null;
let christmasMusic = null;

// Power Bar Logic
const powerBar = {
    value: 0,
    speed: 0.02,
    movingUp: true,
    update: function() {
        if (this.movingUp) {
            this.value += this.speed;
            if (this.value >= 1.0) {
                this.value = 1.0;
                this.movingUp = false;
            }
        } else {
            this.value -= this.speed;
            if (this.value <= 0.0) {
                this.value = 0.0;
                this.movingUp = true;
            }
        }
        // Update DOM
        const ball = document.getElementById('power-ball');
        ball.style.bottom = (this.value * 100) + '%';
    }
};

// --- Audio System ---
function initAudio() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Load Christmas Music
        fetch('generated_music.wav')
            .then(response => response.arrayBuffer())
            .then(arrayBuffer => audioContext.decodeAudioData(arrayBuffer))
            .then(audioBuffer => {
                christmasMusic = audioBuffer;
            })
            .catch(e => console.error("Error loading music:", e));
    }
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
}

function playExplosionSound() {
    if (!audioContext) return;
    
    const t = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    const filter = audioContext.createBiquadFilter();

    // White noise buffer for explosion texture
    const bufferSize = audioContext.sampleRate * 0.5;
    const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }

    const noise = audioContext.createBufferSource();
    noise.buffer = buffer;
    
    // Filter to make it sound deep
    filter.type = 'lowpass';
    filter.frequency.value = 1000;
    
    // Envelope
    gainNode.gain.setValueAtTime(0.5, t);
    gainNode.gain.exponentialRampToValueAtTime(0.01, t + 0.5);

    noise.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    noise.start();
}

function playChristmasMusic() {
    if (!audioContext || !christmasMusic) return;
    
    // Stop previous if any (simple implementation: just play over or ignore)
    // For now, let's just play
    const source = audioContext.createBufferSource();
    source.buffer = christmasMusic;
    const gainNode = audioContext.createGain();
    gainNode.gain.value = 0.5;
    source.connect(gainNode);
    gainNode.connect(audioContext.destination);
    source.start(0);
}

// --- Particle Class ---
class Particle {
    constructor(x, y, color, explosionRadius = 0) {
        this.x = x;
        this.y = y;
        this.color = color; // 'rgb(r, g, b)'
        this.speed = (Math.random() * 2 + 1) * (explosionRadius > 0 ? explosionRadius / 10 : 1);
        this.angle = Math.random() * Math.PI * 2;
        this.gravity = 0.1;
        this.drag = 0.98;
        this.life = 100;
        this.decay = Math.random() * 1.5 + 1.5;
        this.vx = 0;
        this.vy = 0;
        
        // If vx/vy are not set manually later, calculate from speed/angle
        this.useVelocity = false;
    }

    update() {
        if (!this.useVelocity) {
            this.vx = Math.cos(this.angle) * this.speed;
            this.vy = Math.sin(this.angle) * this.speed;
            this.useVelocity = true;
        }

        this.vy += this.gravity;
        this.x += this.vx;
        this.y += this.vy;
        
        this.vx *= this.drag;
        this.vy *= this.drag;
        
        this.life -= this.decay;
    }

    draw() {
        if (this.life <= 0) return;
        
        let size = 2;
        if (this.life > 70) size = 3;
        else if (this.life > 30) size = 2;
        else size = 1;

        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, size, 0, Math.PI * 2);
        ctx.fill();
    }
}

// --- Firework Class ---
class Firework {
    constructor(x, y, targetX, targetY, color, type) {
        this.x = x;
        this.y = y;
        this.targetX = targetX;
        this.targetY = targetY;
        this.color = color;
        this.type = type;
        this.exploded = false;
        this.particles = [];
        this.gravity = 0.2;

        const dy = this.y - this.targetY;
        const neededVy = Math.sqrt(2 * this.gravity * Math.max(dy, 10));
        this.vy = -neededVy * (Math.random() * 0.1 + 1.0);
        
        const timeToPeak = Math.abs(this.vy / this.gravity);
        const dx = this.targetX - this.x;
        this.vx = timeToPeak > 0 ? dx / timeToPeak : 0;
        this.vx += Math.random() - 0.5;
    }

    update() {
        if (!this.exploded) {
            this.x += this.vx;
            this.y += this.vy;
            this.vy += this.gravity;

            if (this.vy >= 0 || (Math.abs(this.x - this.targetX) < 5 && Math.abs(this.y - this.targetY) < 5)) {
                this.explode();
            }
        } else {
            for (let i = this.particles.length - 1; i >= 0; i--) {
                const p = this.particles[i];
                p.update();
                if (p.life <= 0) {
                    this.particles.splice(i, 1);
                }
            }
        }
    }

    draw() {
        if (!this.exploded) {
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, 3, 0, Math.PI * 2);
            ctx.fill();
        } else {
            this.particles.forEach(p => p.draw());
        }
    }

    explode() {
        this.exploded = true;
        playExplosionSound();

        if (this.type === 'sphere') this.createSphere();
        else if (this.type === 'circle' || this.type === 'ring') this.createRing();
        else if (this.type === 'chrysanthemum') this.createChrysanthemum();
        else if (this.type === 'willow') this.createWillow();
        else if (this.type === 'heart') this.createHeart();
        else if (this.type === 'star') this.createStar();
        else if (this.type === 'smiley') this.createSmiley();
        else if (this.type === 'spiral') this.createSpiral();
        else if (this.type === 'waterfall') this.createWaterfall();
        else if (this.type === 'five_star') this.createFiveStar();
        else if (this.type === 'tree') this.createChristmasTree();
        else this.createSphere();
    }

    // --- Shape Generators ---
    createSphere() {
        const num = Math.floor(Math.random() * 30 + 30);
        for(let i=0; i<num; i++) {
            this.particles.push(new Particle(this.x, this.y, this.color, 50));
        }
    }

    createRing() {
        const num = 60;
        const step = (Math.PI * 2) / num;
        for(let i=0; i<num; i++) {
            const p = new Particle(this.x, this.y, this.color, 0);
            p.speed = 4;
            p.angle = i * step;
            p.gravity = 0.05;
            this.particles.push(p);
        }
    }

    createChrysanthemum() {
        const num = 100;
        for(let i=0; i<num; i++) {
            const p = new Particle(this.x, this.y, this.color, 60);
            p.decay = Math.random() + 1.0;
            this.particles.push(p);
        }
    }

    createWillow() {
        const num = 50;
        for(let i=0; i<num; i++) {
            const p = new Particle(this.x, this.y, 'rgb(255, 215, 0)', 20);
            p.speed = Math.random() * 2 + 1;
            p.gravity = 0.15;
            p.drag = 0.92;
            p.decay = Math.random() * 0.5 + 0.5;
            this.particles.push(p);
        }
    }

    createHeart() {
        const num = 80;
        const scale = 0.2;
        for(let i=0; i<num; i++) {
            const t = (i / num) * Math.PI * 2;
            const vx = 16 * Math.pow(Math.sin(t), 3) * scale;
            const vy = -(13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t)) * scale;
            
            const p = new Particle(this.x, this.y, this.color, 0);
            p.vx = vx;
            p.vy = vy;
            p.useVelocity = true;
            p.gravity = 0.05;
            p.decay = 2.0;
            this.particles.push(p);
        }
    }

    createStar() {
        const points = 5;
        const perArm = 10;
        const baseAngle = -Math.PI / 2;
        for(let i=0; i<points; i++) {
            const armAngle = baseAngle + i * (Math.PI * 2 / points);
            for(let j=1; j<=perArm; j++) {
                const speed = 6 * (j / perArm);
                const p = new Particle(this.x, this.y, this.color, 0);
                p.speed = speed;
                p.angle = armAngle;
                p.gravity = 0.05;
                this.particles.push(p);
            }
        }
    }

    createSmiley() {
        this.createRing();
        // Eyes
        [-15, 15].forEach(offset => {
            const p = new Particle(this.x + offset, this.y - 10, this.color, 0);
            p.speed = 1;
            p.angle = -Math.PI/2;
            p.gravity = 0.05;
            this.particles.push(p);
        });
        // Mouth
        const num = 20;
        const start = 0;
        const end = Math.PI;
        for(let i=0; i<num; i++) {
            const angle = start + (i/num) * (end - start);
            const p = new Particle(this.x, this.y + 5, this.color, 0);
            p.speed = 3;
            p.angle = angle;
            p.gravity = 0.05;
            this.particles.push(p);
        }
    }

    createSpiral() {
        const arms = 3;
        const perArm = 20;
        for(let i=0; i<arms; i++) {
            const base = i * (Math.PI * 2 / arms);
            for(let j=0; j<perArm; j++) {
                const angle = base + j * 0.2;
                const speed = 2 + j * 0.2;
                const p = new Particle(this.x, this.y, this.color, 0);
                p.speed = speed;
                p.angle = angle;
                p.gravity = 0.05;
                this.particles.push(p);
            }
        }
    }

    createWaterfall() {
        const num = 60;
        for(let i=0; i<num; i++) {
            const p = new Particle(this.x, this.y, 'rgb(100, 200, 255)', 10);
            p.speed = Math.random() * 2 + 1;
            p.angle = Math.random() > 0.5 ? Math.random() * Math.PI/4 : Math.random() * Math.PI/4 + 3*Math.PI/4;
            if(Math.random() > 0.5) p.angle += Math.PI;
            p.gravity = 0.2;
            p.decay = Math.random() * 0.3 + 0.5;
            this.particles.push(p);
        }
    }

    createFiveStar() {
        const points = 5;
        const outer = 40;
        const inner = 16;
        const step = Math.PI / points;
        let currentAngle = -Math.PI / 2;
        const vertices = [];
        
        for(let i=0; i<points*2; i++) {
            const r = i % 2 === 0 ? outer : inner;
            vertices.push({
                x: Math.cos(currentAngle) * r,
                y: Math.sin(currentAngle) * r
            });
            currentAngle += step;
        }

        const perEdge = 10;
        for(let i=0; i<vertices.length; i++) {
            const start = vertices[i];
            const end = vertices[(i+1) % vertices.length];
            for(let j=0; j<perEdge; j++) {
                const t = j / perEdge;
                const px = start.x * (1-t) + end.x * t;
                const py = start.y * (1-t) + end.y * t;
                
                const speed = 3;
                const p = new Particle(this.x, this.y, this.color, 0);
                p.vx = (px / outer) * speed;
                p.vy = (py / outer) * speed;
                p.useVelocity = true;
                p.gravity = 0.05;
                this.particles.push(p);
            }
        }
    }

    createChristmasTree() {
        const treeColor = 'rgb(34, 139, 34)';
        const trunkColor = 'rgb(139, 69, 19)';
        const expansion = 0.06;
        
        const layers = [
            [[0, -50], [-15, -30], [15, -30]],
            [[0, -30], [-25, -10], [25, -10]],
            [[0, -10], [-35, 10], [35, 10]]
        ];

        layers.forEach(layer => {
            const [top, left, right] = layer;
            const edges = [[top, left], [top, right], [left, right]];
            edges.forEach(([start, end]) => {
                const steps = 20;
                for(let i=0; i<steps; i++) {
                    const t = i / steps;
                    const px = start[0]*(1-t) + end[0]*t;
                    const py = start[1]*(1-t) + end[1]*t;
                    
                    const p = new Particle(this.x, this.y, treeColor, 0);
                    p.vx = px * expansion;
                    p.vy = py * expansion;
                    p.useVelocity = true;
                    p.gravity = 0.05;
                    p.decay = Math.random() * 0.7 + 0.8;
                    this.particles.push(p);
                }
            });
        });

        // Trunk
        const trunkW = 16, trunkH = 20, trunkTop = 10;
        for(let i=0; i<40; i++) {
            const px = Math.random() * trunkW - trunkW/2;
            const py = Math.random() * trunkH + trunkTop;
            const p = new Particle(this.x, this.y, trunkColor, 0);
            p.vx = px * expansion;
            p.vy = py * expansion;
            p.useVelocity = true;
            p.gravity = 0.05;
            p.decay = Math.random() * 0.7 + 0.8;
            this.particles.push(p);
        }

        // Star
        const starPos = [0, -50];
        for(let i=0; i<15; i++) {
            const p = new Particle(this.x, this.y, 'rgb(255, 215, 0)', 0);
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.random() * 5;
            const px = starPos[0] + Math.cos(angle) * dist;
            const py = starPos[1] + Math.sin(angle) * dist;
            p.vx = px * expansion;
            p.vy = py * expansion;
            p.useVelocity = true;
            p.gravity = 0.02;
            this.particles.push(p);
        }

        this.createText("Merry Christmas");
    }

    createText(text) {
        // Off-screen canvas for text analysis
        const offCanvas = document.createElement('canvas');
        const offCtx = offCanvas.getContext('2d');
        offCanvas.width = 400;
        offCanvas.height = 100;
        
        offCtx.font = "bold 40px Arial";
        offCtx.fillStyle = "red";
        offCtx.textAlign = "center";
        offCtx.textBaseline = "middle";
        offCtx.fillText(text, offCanvas.width/2, offCanvas.height/2);

        const imgData = offCtx.getImageData(0, 0, offCanvas.width, offCanvas.height);
        const data = imgData.data;
        const expansion = 0.04;
        
        const startX = -offCanvas.width/2;
        const startY = -offCanvas.height/2 - 80;

        for(let y=0; y<offCanvas.height; y+=2) {
            for(let x=0; x<offCanvas.width; x+=2) {
                const alpha = data[(y * offCanvas.width + x) * 4 + 3];
                if(alpha > 128) {
                    const px = startX + x;
                    const py = startY + y;
                    
                    const p = new Particle(this.x, this.y, 'rgb(255, 50, 50)', 0);
                    p.vx = px * expansion;
                    p.vy = py * expansion;
                    p.useVelocity = true;
                    p.gravity = 0.01;
                    p.decay = Math.random() * 0.5 + 0.5;
                    this.particles.push(p);
                }
            }
        }
    }
}

// --- Main Loop ---
function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
}

window.addEventListener('resize', resize);
resize();

function animate(time) {
    // Delta time could be used for smoother physics, but sticking to per-frame for simplicity port
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'; // Trails
    ctx.fillRect(0, 0, width, height);

    powerBar.update();

    fireworks.forEach((fw, index) => {
        fw.update();
        fw.draw();
        if (fw.exploded && fw.particles.length === 0) {
            fireworks.splice(index, 1);
        }
    });

    requestAnimationFrame(animate);
}

// --- Interaction ---
const buttons = document.querySelectorAll('.fw-btn');
buttons.forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent canvas click
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFwType = btn.dataset.type;
        
        // Music logic
        if (currentFwType === 'tree') {
            playChristmasMusic();
        }

        // Demo shot
        const color = `rgb(${r(100, 255)}, ${r(100, 255)}, ${r(100, 255)})`;
        const minH = height - 200;
        const maxH = 150;
        const targetY = minH - powerBar.value * (minH - maxH);
        
        fireworks.push(new Firework(width/2, height, width/2, targetY, color, currentFwType));
    });
});

canvas.addEventListener('mousedown', (e) => handleInput(e.clientX, e.clientY));
canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    handleInput(touch.clientX, touch.clientY);
}, {passive: false});

function handleInput(x, y) {
    if (!audioContext) initAudio();
    
    const color = `rgb(${r(50, 255)}, ${r(50, 255)}, ${r(50, 255)})`;
    fireworks.push(new Firework(width/2, height, x, y, color, currentFwType));
}

function r(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Fullscreen
document.getElementById('fullscreen-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
});

// Start Overlay
const overlay = document.getElementById('start-overlay');
overlay.addEventListener('click', () => {
    overlay.style.display = 'none';
    initAudio();
    requestAnimationFrame(animate);
});

// Set default active button
buttons[0].classList.add('active');