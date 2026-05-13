const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreElement = document.getElementById('score-value');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('start-btn');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');

let width, height;
let score = 0;
let gameActive = false;
let player;
let bots = [];
let particles = [];

const CONFIG = {
    initialSegmentCount: 5,
    segmentRadius: 10,
    segmentSpacing: 12,
    playerSpeed: 4,
    botSpeed: 3,
    botCount: 8,
    foodCount: 50,
    colors: {
        player: '#00f2ff',
        bot: '#ff007a',
        food: ['#00ff88', '#f2ff00', '#00f2ff', '#ff00f2', '#ff8800']
    }
};

class Food {
    constructor(x, y, value = 1, color = null) {
        this.x = x;
        this.y = y;
        this.value = value;
        this.color = color || CONFIG.colors.food[Math.floor(Math.random() * CONFIG.colors.food.length)];
        this.radius = 3 + Math.random() * 3;
        this.pulse = 0;
    }

    draw() {
        this.pulse += 0.1;
        const currentRadius = this.radius + Math.sin(this.pulse) * 1;
        ctx.beginPath();
        ctx.arc(this.x, this.y, currentRadius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.closePath();
        ctx.shadowBlur = 0;
    }
}

class Segment {
    constructor(x, y, radius, color) {
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.color = color;
    }

    draw(isHead = false, length = 1) {
        ctx.beginPath();
        // Slightly decrease radius towards tail for a tapered look
        const r = isHead ? this.radius : this.radius * 0.9;
        ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        
        ctx.shadowBlur = isHead ? 20 : 5;
        ctx.shadowColor = this.color;
        
        ctx.fill();
        ctx.closePath();
        ctx.shadowBlur = 0;
    }
}

class Worm {
    constructor(x, y, color, isPlayer = false) {
        this.segments = [];
        this.color = color;
        this.angle = Math.random() * Math.PI * 2;
        this.targetAngle = this.angle;
        this.isPlayer = isPlayer;
        this.speed = isPlayer ? CONFIG.playerSpeed : CONFIG.botSpeed;
        this.dead = false;
        
        for (let i = 0; i < CONFIG.initialSegmentCount; i++) {
            this.segments.push(new Segment(x - i * CONFIG.segmentSpacing, y, CONFIG.segmentRadius, color));
        }
    }

    grow() {
        const last = this.segments[this.segments.length - 1];
        this.segments.push(new Segment(last.x, last.y, CONFIG.segmentRadius, this.color));
    }

    update() {
        if (this.dead) return;

        const head = this.segments[0];
        
        // Smoothen angle transition
        let angleDiff = this.targetAngle - this.angle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        this.angle += angleDiff * 0.15;

        // Move head
        head.x += Math.cos(this.angle) * this.speed;
        head.y += Math.sin(this.angle) * this.speed;

        // Wrap around
        if (head.x < 0) head.x = width;
        if (head.x > width) head.x = 0;
        if (head.y < 0) head.y = height;
        if (head.y > height) head.y = 0;

        // Update body segments
        for (let i = 1; i < this.segments.length; i++) {
            const current = this.segments[i];
            const prev = this.segments[i - 1];
            
            const dx = prev.x - current.x;
            const dy = prev.y - current.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > CONFIG.segmentSpacing) {
                const angle = Math.atan2(dy, dx);
                current.x = prev.x - Math.cos(angle) * CONFIG.segmentSpacing;
                current.y = prev.y - Math.sin(angle) * CONFIG.segmentSpacing;
            }
        }

        // Bot AI: search for food
        if (!this.isPlayer) {
            let closestFood = null;
            let minDist = 200; // Detection range

            foods.forEach(food => {
                const dx = head.x - food.x;
                const dy = head.y - food.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < minDist) {
                    minDist = dist;
                    closestFood = food;
                }
            });

            if (closestFood) {
                this.targetAngle = Math.atan2(closestFood.y - head.y, closestFood.x - head.x);
            } else if (Math.random() < 0.02) {
                this.targetAngle += (Math.random() - 0.5) * 2;
            }
        }

        // Food collection
        foods.forEach((food, index) => {
            const dx = head.x - food.x;
            const dy = head.y - food.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < head.radius + food.radius) {
                foods.splice(index, 1);
                this.grow();
                if (this.isPlayer) {
                    score += 10;
                    scoreElement.textContent = score;
                }
            }
        });
    }

    draw() {
        if (this.dead) return;
        for (let i = this.segments.length - 1; i >= 0; i--) {
            this.segments[i].draw(i === 0, this.segments.length);
        }
    }

    die() {
        this.dead = true;
        createExplosion(this.segments[0].x, this.segments[0].y, this.color);
        // Drop dots
        this.segments.forEach((seg, i) => {
            if (i % 2 === 0) { // Every second segment drops a dot
                foods.push(new Food(seg.x, seg.y, 1, this.color));
            }
        });
    }

    checkCollision(otherWorm) {
        if (this.dead || otherWorm.dead) return false;
        const head = this.segments[0];
        
        for (let i = 0; i < otherWorm.segments.length; i++) {
            const segment = otherWorm.segments[i];
            const dx = head.x - segment.x;
            const dy = head.y - segment.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < head.radius + segment.radius) {
                // If I hit someone's head directly, both might die or just smaller
                if (i === 0) {
                     if (this.segments.length < otherWorm.segments.length) {
                        return true; // I die
                     }
                } else {
                    // I hit their body
                    if (this.segments.length < otherWorm.segments.length) {
                        return true; // I die because I'm smaller
                    } else {
                        // I'm bigger, they should die?
                        // The user said: "if you are bigger than someone then if they run into you they di"
                        // This implies if THEY (other) run into ME (this), and ME is bigger, THEY die.
                        // So in this loop, if 'this' is checking collision, it's 'this' running into 'other'.
                        // To implement "if they run into you they die", we need to check both sides.
                        return true; 
                    }
                }
            }
        }
        return false;
    }
}

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.vx = (Math.random() - 0.5) * 10;
        this.vy = (Math.random() - 0.5) * 10;
        this.alpha = 1;
        this.radius = Math.random() * 3 + 1;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.alpha -= 0.02;
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.restore();
    }
}

function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
}

const keys = {};
window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    updateTargetAngle();
});
window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
    updateTargetAngle();
});

function updateTargetAngle() {
    if (!player || player.dead) return;
    
    let dx = 0;
    let dy = 0;

    if (keys['arrowleft'] || keys['a']) dx -= 1;
    if (keys['arrowright'] || keys['d']) dx += 1;
    if (keys['arrowup'] || keys['w']) dy -= 1;
    if (keys['arrowdown'] || keys['s']) dy += 1;

    if (dx !== 0 || dy !== 0) {
        player.targetAngle = Math.atan2(dy, dx);
    }
}

let foods = [];

function init() {
    resize();
    score = 0;
    scoreElement.textContent = score;
    
    player = new Worm(width / 2, height / 2, CONFIG.colors.player, true);
    bots = [];
    for (let i = 0; i < CONFIG.botCount; i++) {
        bots.push(new Worm(
            Math.random() * width,
            Math.random() * height,
            CONFIG.colors.bot
        ));
    }
    
    foods = [];
    for (let i = 0; i < CONFIG.foodCount; i++) {
        foods.push(new Food(Math.random() * width, Math.random() * height));
    }
    
    particles = [];
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 30; i++) {
        particles.push(new Particle(x, y, color));
    }
}

function gameOver() {
    if (player.dead) return;
    player.die();
    gameActive = false;
    
    setTimeout(() => {
        overlay.classList.remove('hidden');
        overlayTitle.textContent = "GAME OVER";
        overlayDesc.textContent = `You reached a length of ${player.segments.length} and scored ${score} points!`;
        startBtn.textContent = "EVOLVE AGAIN";
    }, 1500);
}

function update() {
    if (!gameActive && particles.length === 0) return;

    if (player && !player.dead) {
        player.update();
        score++;
        scoreElement.textContent = score;
    }
    
    bots.forEach((bot, botIdx) => {
        if (bot.dead) return;
        bot.update();
        
        // Player hits bot
        if (!player.dead && player.checkCollision(bot)) {
            if (player.segments.length < bot.segments.length) {
                gameOver();
            } else {
                bot.die();
                score += 500;
            }
        }
        
        // Bot hits player
        if (!player.dead && bot.checkCollision(player)) {
            if (bot.segments.length < player.segments.length) {
                bot.die();
                score += 500;
            } else {
                gameOver();
            }
        }

        // Bot hits other bot
        bots.forEach((otherBot, otherIdx) => {
            if (botIdx !== otherIdx && !otherBot.dead && bot.checkCollision(otherBot)) {
                if (bot.segments.length < otherBot.segments.length) {
                    bot.die();
                } else {
                    otherBot.die();
                }
            }
        });
    });

    // Cleanup dead bots and spawn new ones
    bots = bots.filter(b => {
        if (b.dead && particles.length === 0) return false;
        return true;
    });
    
    if (bots.filter(b => !b.dead).length < CONFIG.botCount) {
        bots.push(new Worm(Math.random() * width, Math.random() * height, CONFIG.colors.bot));
    }

    // Respawn food
    while (foods.length < CONFIG.foodCount) {
        foods.push(new Food(Math.random() * width, Math.random() * height));
    }

    particles.forEach((p, i) => {
        p.update();
        if (p.alpha <= 0) particles.splice(i, 1);
    });
}

function draw() {
    ctx.clearRect(0, 0, width, height);
    
    // Draw background grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const gridSize = 50;
    for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }

    foods.forEach(f => f.draw());
    if (player) player.draw();
    bots.forEach(bot => bot.draw());
    particles.forEach(p => p.draw());
}

function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
}

startBtn.addEventListener('click', () => {
    overlay.classList.add('hidden');
    init();
    gameActive = true;
});

window.addEventListener('resize', resize);
resize();
loop();

