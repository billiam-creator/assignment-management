const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('config');
const { check, validationResult } = require('express-validator');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const User = require('../models/User');
const Course = require('../models/Course'); 
const EnrollmentRequest = require('../models/EnrollmentRequest'); 

const getMailerConfig = () => {
    const {
        SMTP_HOST,
        SMTP_PORT,
        SMTP_USER,
        SMTP_PASS,
        SMTP_SECURE,
        SMTP_FROM,
        FRONTEND_BASE_URL,
    } = process.env;

    return {
        host: SMTP_HOST,
        port: SMTP_PORT ? Number(SMTP_PORT) : undefined,
        secure: SMTP_SECURE === 'true',
        auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
        from: SMTP_FROM,
        frontendBaseUrl: FRONTEND_BASE_URL || 'http://localhost:3000',
    };
};

const createTransporter = (mailerConfig) => {
    if (!mailerConfig.host || !mailerConfig.port || !mailerConfig.from) {
        return null;
    }

    return nodemailer.createTransport({
        host: mailerConfig.host,
        port: mailerConfig.port,
        secure: mailerConfig.secure,
        auth: mailerConfig.auth,
    });
};


router.post(
    '/register',
    [
        check('username', 'Username is required').not().isEmpty(),
        check('email', 'Please include a valid email').isEmail(),
        check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 }),
        check('role', 'Role is required').isIn(['student', 'teacher', 'admin']),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { username, email, password, role, courses } = req.body;

        try {
            let user = await User.findOne({ $or: [{ email }, { username }] });
            if (user) {
                return res.status(400).json({ message: 'User with this email or username already exists' });
            }

            user = new User({
                username,
                email,
                password,
                role,
            });

            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(password, salt);

            await user.save();

       
            if (role === 'student' && courses && Array.isArray(courses) && courses.length > 0) {
                for (const courseId of courses) {
                    const courseExists = await Course.findById(courseId);
                    if (courseExists) {
                        const newRequest = new EnrollmentRequest({
                            student: user._id,
                            course: courseId,
                            status: 'pending',
                        });
                        await newRequest.save();
                    } else {
                        console.warn(`Course with ID ${courseId} not found for enrollment request.`);
                    }
                }
            }

            res.status(201).json({ message: 'User registered successfully!', role: user.role, name: user.username });
        } catch (err) {
            console.error(err.message);
            res.status(500).send('Server error');
        }
    }
);


router.post(
    '/login',
    [
        check('identifier', 'Please include a valid email or username').not().isEmpty(),
        check('password', 'Password is required').exists(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { identifier, password } = req.body;

        try {
            let user = await User.findOne({ $or: [{ email: identifier }, { username: identifier }] });
            if (!user) {
                return res.status(400).json({ message: 'Invalid Credentials' });
            }

            const isMatch = await bcrypt.compare(password, user.password);
            if (!isMatch) {
                return res.status(400).json({ message: 'Invalid Credentials' });
            }

            const payload = {
                user: {
                    id: user.id,
                    role: user.role,
                    name: user.username 
                },
            };

            jwt.sign(
                payload,
                config.get('jwtSecret'),
                { expiresIn: '1h' },
                (err, token) => {
                    if (err) throw err;
                    res.json({ token, role: payload.user.role, name: payload.user.name, message: 'Login successful!' });
                }
            );
        } catch (err) {
            console.error(err.message);
            res.status(500).send('Server error');
        }
    }
);

router.post(
    '/forgot-password',
    [check('email', 'Please include a valid email').isEmail()],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { email } = req.body;
        const mailerConfig = getMailerConfig();
        const transporter = createTransporter(mailerConfig);

        if (!transporter) {
            return res.status(500).json({ message: 'Email service is not configured.' });
        }

        try {
            const user = await User.findOne({ email });
            if (!user) {
                return res.status(200).json({ message: 'If an account exists, a reset link has been sent.' });
            }

            const resetToken = crypto.randomBytes(32).toString('hex');
            const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');

            user.resetPasswordToken = hashedToken;
            user.resetPasswordExpires = Date.now() + 1000 * 60 * 60;
            await user.save();

            const resetUrl = `${mailerConfig.frontendBaseUrl}/reset-password/${resetToken}`;

            await transporter.sendMail({
                from: mailerConfig.from,
                to: user.email,
                subject: 'Password reset request',
                text: `You requested a password reset. Use the link to reset your password: ${resetUrl}`,
                html: `<p>You requested a password reset.</p><p><a href="${resetUrl}">Click here to reset your password</a></p>`,
            });

            return res.status(200).json({ message: 'If an account exists, a reset link has been sent.' });
        } catch (err) {
            console.error(err.message);
            return res.status(500).json({ message: 'Failed to process password reset.' });
        }
    }
);

router.get('/verify-reset-token/:token', async (req, res) => {
    try {
        const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');
        const user = await User.findOne({
            resetPasswordToken: hashedToken,
            resetPasswordExpires: { $gt: Date.now() },
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired reset token.' });
        }

        return res.status(200).json({ message: 'Token is valid.' });
    } catch (err) {
        console.error(err.message);
        return res.status(500).json({ message: 'Failed to verify reset token.' });
    }
});

router.post(
    '/reset-password/:token',
    [check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 })],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        try {
            const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');
            const user = await User.findOne({
                resetPasswordToken: hashedToken,
                resetPasswordExpires: { $gt: Date.now() },
            });

            if (!user) {
                return res.status(400).json({ message: 'Invalid or expired reset token.' });
            }

            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(req.body.password, salt);
            user.resetPasswordToken = undefined;
            user.resetPasswordExpires = undefined;
            await user.save();

            return res.status(200).json({ message: 'Password has been reset successfully.' });
        } catch (err) {
            console.error(err.message);
            return res.status(500).json({ message: 'Failed to reset password.' });
        }
    }
);

module.exports = router;
