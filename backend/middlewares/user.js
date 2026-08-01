const jwt = require("jsonwebtoken")

function userMiddleware(req, res, next) {
    try {
        const authHeader = req.headers.authorization
        const JWT_USER_PASSWORD = process.env.JWT_USER_PASSWORD?.trim() || 'fallback-secret-key'
        
        if (!authHeader) {
            console.error('Authorization header missing');
            return res.status(401).json({
                message: "Authorization header missing"
            });
        }
        
        const token = authHeader.split(" ")[1]?.trim();
        console.log('Auth header present:', Boolean(authHeader), 'token prefix:', token ? `${token.slice(0, 10)}...` : 'none', 'jwt secret loaded:', Boolean(process.env.JWT_USER_PASSWORD));
        
        if (!token) {
            return res.status(401).json({
                message: "Token missing"
            });
        }
        
        const decoded = jwt.verify(token, JWT_USER_PASSWORD)
        
        if (decoded && decoded.id) {
            req.userId = decoded.id
            next()
        } else {
            return res.status(401).json({
                message: "Invalid token"
            });
        }
    } catch (error) {
        console.error('JWT verification failed:', error.name, error.message);
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                message: "Token expired"
            });
        } else if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({
                message: "Invalid token"
            });
        } else {
            return res.status(500).json({
                message: "Authentication error"
            });
        }
    }
}

module.exports = {
    userMiddleware
}