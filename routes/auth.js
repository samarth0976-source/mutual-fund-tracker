import crypto from 'crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { toPublicUser } from '../lib/userStore.js';

const USERNAME_PATTERN = /^[\p{L}\p{N} ._-]{3,30}$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isText = (value) => typeof value === 'string' && value !== '';

// Blocks after 10 failures in 15 minutes for the same account and IP address
const limitFailures = (getAccount) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(getAccount(req)).toLowerCase()}`,
    message: { error: 'Too many failed attempts. Please try again in 15 minutes.' }
});

export const createAuth = ({ User, userStore, getJwtSecret }) => {
    const signIn = async (user) => {
        const publicUser = toPublicUser(user);
        const token = jwt.sign(
            { id: publicUser.id, username: publicUser.username, email: publicUser.email },
            await getJwtSecret(),
            { expiresIn: '7d' }
        );
        return { token, user: publicUser };
    };

    const authenticate = async (req, res, next) => {
        const token = req.get('authorization')?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Access token required' });

        const secret = await getJwtSecret();
        try {
            req.user = jwt.verify(token, secret, { algorithms: ['HS256'] });
        } catch {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        next();
    };

    // Reads the account rather than the token, which can be up to 7 days out of date
    const requirePro = async (req, res, next) => {
        const user = await userStore.expireIfLapsed(await userStore.findById(req.user.id));
        if (!user?.isPro) return res.status(403).json({ error: 'This is a Pro feature' });
        next();
    };

    const signupLimiter = rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 50,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many signups. Please try again later.' }
    });

    const router = express.Router();

    router.post('/signup', signupLimiter, async (req, res) => {
        const { username, email, password } = req.body || {};

        // Requiring text also stops MongoDB query operators being sent as objects
        if (![username, email, password].every(isText)) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        // Without "@", a username can never be mistaken for someone's email at login
        if (!USERNAME_PATTERN.test(username.trim())) {
            return res.status(400).json({ error: 'Username must be 3-30 letters, numbers, spaces, dots, dashes or underscores' });
        }
        if (!EMAIL_PATTERN.test(email.trim())) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }
        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        const details = {
            username: username.trim(),
            email: email.trim().toLowerCase(),
            password: await bcrypt.hash(password, 10)
        };

        let user;
        if (User) {
            const taken = await User.exists({ $or: [{ email: details.email }, { username: details.username }] });
            try {
                user = taken ? null : await User.create(details);
            } catch (error) {
                if (error.code !== 11000) throw error; // 11000: someone took the name just now
                user = null;
            }
        } else {
            user = await userStore.addFileUser({
                id: crypto.randomUUID(), ...details, createdAt: new Date().toISOString(), isPro: false
            });
        }

        if (!user) return res.status(400).json({ error: 'User already exists' });
        res.json(await signIn(user));
    });

    router.post('/login', limitFailures(req => req.body?.emailOrUsername), async (req, res) => {
        const { emailOrUsername, password } = req.body || {};
        if (![emailOrUsername, password].every(isText)) {
            return res.status(400).json({ error: 'Credentials required' });
        }

        const login = emailOrUsername.trim();
        const user = User
            ? await User.findOne({ $or: [{ email: login.toLowerCase() }, { username: login }] })
            : await userStore.findFileUserByLogin(login);

        if (!user || !await bcrypt.compare(password, user.password)) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        res.json(await signIn(await userStore.expireIfLapsed(user)));
    });

    router.get('/user', authenticate, async (req, res) => {
        const user = await userStore.expireIfLapsed(await userStore.findById(req.user.id));
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({ user: toPublicUser(user) });
    });

    router.post('/password', authenticate, limitFailures(req => req.user.id), async (req, res) => {
        const { currentPassword, newPassword } = req.body || {};
        if (![currentPassword, newPassword].every(isText)) {
            return res.status(400).json({ error: 'Both passwords are required' });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        const user = await userStore.findById(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        if (!await bcrypt.compare(currentPassword, user.password)) {
            return res.status(400).json({ error: 'Your current password is wrong' });
        }
        await userStore.setPassword(req.user.id, await bcrypt.hash(newPassword, 10));
        res.json({ message: 'Password changed' });
    });

    // Removes the user and everything saved under their account
    router.delete('/account', authenticate, async (req, res) => {
        if (!await userStore.deleteAccount(req.user.id)) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json({ message: 'Account deleted successfully' });
    });

    return { router, authenticate, requirePro };
};
