const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

// Cargar variables de entorno
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'tu-secret-key-super-seguro-cambiar-en-produccion';
const NODE_ENV = process.env.NODE_ENV || 'development';

// Middleware
app.use(cors());
app.use(express.json());

// Logging middleware (solo en desarrollo)
if (NODE_ENV === 'development') {
    app.use((req, res, next) => {
        console.log(`📨 ${req.method} ${req.url} - From: ${req.ip}`);
        next();
    });
}

// Database (JSON files)
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const NEWS_FILE = path.join(DATA_DIR, 'news.json');

// Crear carpeta data si no existe
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR);
}

// Inicializar archivo de usuarios si no existe
if (!fs.existsSync(USERS_FILE)) {
    const adminPassword = bcrypt.hashSync('TrafficBoost2025!', 10);
    const defaultUsers = [
        {
            id: '1',
            email: 'admin@trafficboost.com',
            password: adminPassword,
            name: 'Admin TrafficBoost',
            role: 'admin',
            createdAt: new Date().toISOString()
        }
    ];
    fs.writeFileSync(USERS_FILE, JSON.stringify(defaultUsers, null, 2));
}

// Inicializar archivo de noticias si no existe
if (!fs.existsSync(NEWS_FILE)) {
    fs.writeFileSync(NEWS_FILE, JSON.stringify([], null, 2));
}

// Helper functions
const readUsers = () => {
    try {
        return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    } catch (error) {
        console.error('Error reading users:', error);
        return [];
    }
};

const readNews = () => {
    try {
        return JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8'));
    } catch (error) {
        console.error('Error reading news:', error);
        return [];
    }
};

const writeUsers = (users) => {
    try {
        fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
    } catch (error) {
        console.error('Error writing users:', error);
    }
};

const writeNews = (news) => {
    try {
        fs.writeFileSync(NEWS_FILE, JSON.stringify(news, null, 2));
    } catch (error) {
        console.error('Error writing news:', error);
    }
};

// Auth middleware
const authMiddleware = (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'No autorizado'
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        res.status(401).json({
            success: false,
            message: 'Token inválido'
        });
    }
};

// ============================================
// HEALTH CHECK & ROOT
// ============================================

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: NODE_ENV
    });
});

app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'TrafficBoost API v1.0',
        version: '1.0.0',
        endpoints: {
            health: '/health',
            news: '/api/news',
            newsById: '/api/news/:slug',
            login: '/api/auth/login',
            register: '/api/auth/register',
            adminNews: '/api/admin/news'
        }
    });
});

// ============================================
// AUTH ROUTES
// ============================================

// Login
app.post('/api/auth/login', (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email y contraseña son requeridos'
            });
        }

        const users = readUsers();
        const user = users.find(u => u.email === email);

        if (!user || !bcrypt.compareSync(password, user.password)) {
            return res.status(401).json({
                success: false,
                message: 'Credenciales inválidas'
            });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({
            success: true,
            data: {
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                    planType: 'free',
                    createdAt: user.createdAt
                },
                accessToken: token,
                refreshToken: token
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            message: 'Error en el servidor'
        });
    }
});

// Register
app.post('/api/auth/register', (req, res) => {
    try {
        const { email, password, name } = req.body;

        if (!email || !password || !name) {
            return res.status(400).json({
                success: false,
                message: 'Todos los campos son requeridos'
            });
        }

        const users = readUsers();

        if (users.find(u => u.email === email)) {
            return res.status(400).json({
                success: false,
                message: 'El email ya está registrado'
            });
        }

        const newUser = {
            id: Date.now().toString(),
            email,
            password: bcrypt.hashSync(password, 10),
            name,
            role: 'user',
            createdAt: new Date().toISOString()
        };

        users.push(newUser);
        writeUsers(users);

        const token = jwt.sign(
            { id: newUser.id, email: newUser.email, role: newUser.role },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({
            success: true,
            data: {
                user: {
                    id: newUser.id,
                    email: newUser.email,
                    name: newUser.name,
                    role: newUser.role,
                    planType: 'free',
                    createdAt: newUser.createdAt
                },
                accessToken: token,
                refreshToken: token
            }
        });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({
            success: false,
            message: 'Error en el servidor'
        });
    }
});

// ============================================
// NEWS ROUTES (PUBLIC)
// ============================================

// Get all news (paginated)
app.get('/api/news', (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const category = req.query.category;
        const search = req.query.search;

        let news = readNews();

        // Filter by category
        if (category) {
            news = news.filter(n => n.category === category);
        }

        // Filter by search
        if (search) {
            const searchLower = search.toLowerCase();
            news = news.filter(n =>
                n.title.toLowerCase().includes(searchLower) ||
                n.content.toLowerCase().includes(searchLower)
            );
        }

        // Sort by date (newest first)
        news.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

        // Paginate
        const total = news.length;
        const startIndex = (page - 1) * limit;
        const endIndex = startIndex + limit;
        const paginatedNews = news.slice(startIndex, endIndex);

        res.json({
            success: true,
            data: {
                news: paginatedNews,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                    hasMore: endIndex < total
                }
            }
        });
    } catch (error) {
        console.error('Get news error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al obtener noticias'
        });
    }
});

// Get news by slug
app.get('/api/news/:slug', (req, res) => {
    try {
        const news = readNews();
        const article = news.find(n => n.slug === req.params.slug);

        if (!article) {
            return res.status(404).json({
                success: false,
                message: 'Noticia no encontrada'
            });
        }

        res.json({
            success: true,
            data: article
        });
    } catch (error) {
        console.error('Get news by slug error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al obtener noticia'
        });
    }
});

// ============================================
// ADMIN NEWS ROUTES (PROTECTED)
// ============================================

// Create news
app.post('/api/admin/news', authMiddleware, (req, res) => {
    try {
        const news = readNews();

        const newArticle = {
            id: Date.now().toString(),
            slug: req.body.title
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/\s+/g, '-')
                .replace(/[^\w-]/g, ''),
            title: req.body.title,
            subtitle: req.body.subtitle || '',
            excerpt: req.body.excerpt || '',
            content: req.body.content,
            coverImage: req.body.coverImage || null,
            category: req.body.category,
            tags: req.body.tags || [],
            authorName: req.body.authorName || '',
            authorCompany: req.body.authorCompany || '',
            destinationUrl: req.body.destinationUrl || null,
            viewCount: 0,
            clickCount: 0,
            shareCount: 0,
            publishedAt: new Date().toISOString(),
            createdBy: req.user.id
        };

        news.push(newArticle);
        writeNews(news);

        res.json({
            success: true,
            data: newArticle
        });
    } catch (error) {
        console.error('Create news error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al crear noticia'
        });
    }
});

// Update news
app.put('/api/admin/news/:id', authMiddleware, (req, res) => {
    try {
        let news = readNews();
        const index = news.findIndex(n => n.id === req.params.id);

        if (index === -1) {
            return res.status(404).json({
                success: false,
                message: 'Noticia no encontrada'
            });
        }

        news[index] = {
            ...news[index],
            ...req.body,
            id: news[index].id, // Preserve ID
            publishedAt: news[index].publishedAt, // Preserve original date
            updatedAt: new Date().toISOString(),
            updatedBy: req.user.id
        };

        writeNews(news);

        res.json({
            success: true,
            data: news[index]
        });
    } catch (error) {
        console.error('Update news error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al actualizar noticia'
        });
    }
});

// Delete news
app.delete('/api/admin/news/:id', authMiddleware, (req, res) => {
    try {
        let news = readNews();
        const filteredNews = news.filter(n => n.id !== req.params.id);

        if (news.length === filteredNews.length) {
            return res.status(404).json({
                success: false,
                message: 'Noticia no encontrada'
            });
        }

        writeNews(filteredNews);

        res.json({
            success: true,
            message: 'Noticia eliminada correctamente'
        });
    } catch (error) {
        console.error('Delete news error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al eliminar noticia'
        });
    }
});

// ============================================
// METRICS
// ============================================

app.post('/api/metrics/track', authMiddleware, (req, res) => {
    try {
        // TODO: Implementar tracking real
        res.json({
            success: true,
            data: {
                metricId: Date.now().toString(),
                isSuspicious: false,
                tracked: true
            }
        });
    } catch (error) {
        console.error('Track metrics error:', error);
        res.status(500).json({
            success: false,
            message: 'Error al registrar métrica'
        });
    }
});

// ============================================
// ERROR HANDLING
// ============================================

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Endpoint no encontrado',
        path: req.path
    });
});

// Error handler
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({
        success: false,
        message: 'Error interno del servidor'
    });
});

// ============================================
// START SERVER
// ============================================

app.listen(PORT, '0.0.0.0', () => {
    console.log(`
╔═══════════════════════════════════════╗
║   🚀 TrafficBoost API v1.0            ║
╠═══════════════════════════════════════╣
║   📡 Port: ${PORT.toString().padEnd(28)}║
║   🌍 Environment: ${NODE_ENV.padEnd(20)}║
╠═══════════════════════════════════════╣
║   Endpoints:                          ║
║   GET  /health                        ║
║   GET  /api/news                      ║
║   POST /api/auth/login                ║
║   POST /api/auth/register             ║
║   POST /api/admin/news                ║
╚═══════════════════════════════════════╝
    `);

    if (NODE_ENV === 'development') {
        console.log(`💻 Local:   http://localhost:${PORT}`);
        console.log(`📱 Network: http://192.168.0.76:${PORT}`);
    }
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM signal received: closing HTTP server');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('SIGINT signal received: closing HTTP server');
    process.exit(0);
});