import express from 'express';
import { signSession } from '../middleware/auth.js';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import OTP from '../models/OTP.js';
import RateLimit from '../models/RateLimit.js';
import rateLimit from 'express-rate-limit';

const router = express.Router();
const google = new OAuth2Client();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // Limit each IP to 10 requests per windowMs
  message: { error: 'Too many login attempts, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
});

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // Limit each IP to 5 signups per hour
  message: { error: 'Too many accounts created from this IP, please try again after an hour' },
  standardHeaders: true,
  legacyHeaders: false,
});
router.post('/send-signup-otp', signupLimiter, async (req, res) => {
  try {
    if (!User.db || User.db.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available. Please install MongoDB.' });
    }
    const { email, password, name } = req.body;
    
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      return res.status(400).json({ error: 'Invalid input format' });
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    // Validate password strength
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (!/[A-Z]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one uppercase letter' });
    }
    if (!/[a-z]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one lowercase letter' });
    }
    if (!/[0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one number' });
    }
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one special character' });
    }
    
    // Validate name
    if (!name || name.trim().length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long' });
    }
    
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    // Check rate limit for OTPs
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const dailyRequests = await RateLimit.countDocuments({
      email,
      type: 'SIGNUP_OTP',
      createdAt: { $gte: todayStart }
    });

    if (dailyRequests >= 5) {
      return res.status(429).json({ error: 'Maximum signup OTP requests (5) reached for today. Try again tomorrow.' });
    }

    // Check resend cooldown (1m 45s = 105000ms)
    const lastRequest = await RateLimit.findOne({ email, type: 'SIGNUP_OTP' }).sort({ createdAt: -1 });
    if (lastRequest && (Date.now() - new Date(lastRequest.createdAt).getTime() < 105000)) {
      return res.status(429).json({ error: 'Please wait 1m 45s before requesting another OTP.' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Save OTP to db
    await OTP.findOneAndDelete({ email }); // remove old ones
    await OTP.create({ email, otp, attempts: 0 });

    // Record rate limit
    await RateLimit.create({ email, type: 'SIGNUP_OTP' });

    // Send via Brevo API
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'MakeChat', email: 'scatchotp@gmail.com' },
        to: [{ email, name }],
        subject: 'Verify your MakeChat account',
        htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>MakeChat Signup Verification</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0B0C10; color: #ffffff; -webkit-font-smoothing: antialiased;">
  <div style="background-color: #0B0C10; background-image: radial-gradient(circle at top center, rgba(37, 99, 235, 0.15) 0%, rgba(11, 12, 16, 0) 60%); padding: 40px 10px; width: 100%; box-sizing: border-box;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table cellpadding="0" cellspacing="0" border="0" style="max-width: 500px; width: 100%; background-color: #121319; border: 1px solid rgba(255,255,255,0.08); border-radius: 20px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); overflow: hidden;">
            <tr>
              <td style="height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent); font-size: 1px; line-height: 1px;">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding: 32px 20px;">
                <div style="margin-bottom: 24px;">
                  <img src="https://res.cloudinary.com/durcxd0dn/image/upload/v1736683562/cropped_circle_image_no7c6p.png" alt="MakeChat Logo" style="width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1); padding: 4px; box-shadow: 0 0 20px rgba(255,255,255,0.05);">
                  <div style="font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px; margin-top: 16px;">MakeChat</div>
                </div>
                <div style="font-size: 22px; font-weight: 600; margin-bottom: 16px; color: #F9FAFB; letter-spacing: -0.3px;">Verify your email</div>
                <div style="font-size: 15px; color: #9CA3AF; line-height: 1.6; margin-bottom: 32px;">
                  Hello <strong style="color: #ffffff;">${name}</strong>,<br><br>
                  Please use the verification code below to complete your MakeChat signup.
                </div>
                <div style="background-color: #0A0A0C; background-image: linear-gradient(180deg, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0) 100%); border: 1px solid rgba(37, 99, 235, 0.3); border-radius: 16px; padding: 24px 16px; margin-bottom: 32px; box-shadow: inset 0 0 30px rgba(37, 99, 235, 0.05);">
                  <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #60A5FA; font-weight: 600; margin-bottom: 16px; opacity: 0.9;">Verification Code</div>
                  <div style="font-size: 32px; font-weight: 700; color: #3B82F6; letter-spacing: 8px; margin: 0; font-family: 'Courier New', Courier, monospace; text-shadow: 0 0 20px rgba(37, 99, 235, 0.4);">${otp}</div>
                </div>
                <div style="font-size: 14px; color: #9CA3AF; line-height: 1.6; margin-bottom: 0;">
                  This code expires in <strong style="color: #ffffff;">5 minutes</strong>.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Brevo API Error:', errorData);
      return res.status(500).json({ error: 'Failed to send OTP email' });
    }

    res.json({ message: 'OTP sent successfully' });
  } catch (error) {
    console.error('Send signup OTP error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/signup', signupLimiter, async (req, res) => {
  try {
    if (!User.db || User.db.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available. Please install MongoDB.' });
    }
    const { email, password, name, otp } = req.body;
    
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string' || typeof otp !== 'string') {
      return res.status(400).json({ error: 'Invalid input format' });
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    // Validate password strength
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (!/[A-Z]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one uppercase letter' });
    }
    if (!/[a-z]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one lowercase letter' });
    }
    if (!/[0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one number' });
    }
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one special character' });
    }
    
    // Validate name
    if (!name || name.trim().length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long' });
    }
    
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    // Verify OTP
    const cleanEmail = email.toLowerCase().trim();
    const otpRecord = await OTP.findOne({ email: cleanEmail });
    if (!otpRecord) {
      return res.status(400).json({ error: 'OTP expired or not found. Please request a new one.' });
    }
    if (otpRecord.attempts >= 3) {
      await OTP.findOneAndDelete({ email: cleanEmail });
      return res.status(429).json({ error: 'Maximum OTP verification attempts reached. Please request a new OTP.' });
    }
    if (otpRecord.otp !== otp) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const attemptsLeft = 3 - otpRecord.attempts;
      return res.status(400).json({ error: `Invalid OTP. You have ${attemptsLeft} attempt(s) left.` });
    }

    const user = new User({ email, password, name });
    await user.save();

    // Delete OTP after successful signup
    await OTP.deleteOne({ email: cleanEmail });

    // Send welcome email via Brevo
    try {
      await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'accept': 'application/json',
          'api-key': process.env.BREVO_API_KEY,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          sender: { name: 'MakeChat', email: 'scatchotp@gmail.com' },
          to: [{ email, name: user.name }],
          subject: 'Welcome to MakeChat!',
          htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to MakeChat!</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0B0C10; color: #ffffff; -webkit-font-smoothing: antialiased;">
  <div style="background-color: #0B0C10; background-image: radial-gradient(circle at top center, rgba(37, 99, 235, 0.15) 0%, rgba(11, 12, 16, 0) 60%); padding: 40px 10px; width: 100%; box-sizing: border-box;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table cellpadding="0" cellspacing="0" border="0" style="max-width: 500px; width: 100%; background-color: #121319; border: 1px solid rgba(255,255,255,0.08); border-radius: 20px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); overflow: hidden;">
            <tr>
              <td style="height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent); font-size: 1px; line-height: 1px;">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding: 32px 20px;">
                <div style="margin-bottom: 24px;">
                  <img src="https://res.cloudinary.com/durcxd0dn/image/upload/v1736683562/cropped_circle_image_no7c6p.png" alt="MakeChat Logo" style="width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1); padding: 4px; box-shadow: 0 0 20px rgba(255,255,255,0.05);">
                  <div style="font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px; margin-top: 16px;">MakeChat</div>
                </div>
                <div style="font-size: 22px; font-weight: 600; margin-bottom: 16px; color: #F9FAFB; letter-spacing: -0.3px;">Welcome aboard!</div>
                <div style="font-size: 15px; color: #9CA3AF; line-height: 1.6; margin-bottom: 32px;">
                  Hello <strong style="color: #ffffff;">${user.name}</strong>,<br><br>
                  We are thrilled to have you join MakeChat! You can now start chatting, connecting with others, and exploring our features.
                </div>
                <div style="font-size: 12px; color: #6B7280; margin-top: 48px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.06); line-height: 1.5;">
                  &copy; ${new Date().getFullYear()} MakeChat Intelligence.<br>
                  Automated welcome message.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
        })
      });
    } catch (emailError) {
      console.error('Failed to send welcome email:', emailError);
    }

    const token = signSession(user._id);
    res.json({ token, user: { id: user._id, email, name, avatar: user.avatar } });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    if (!User.db || User.db.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available. Please install MongoDB.' });
    }
    const { email, password } = req.body;
    
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Invalid input format' });
    }
    
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const isValid = await user.comparePassword(password);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = signSession(user._id);
    res.json({ token, user: { id: user._id, email: user.email, name: user.name, avatar: user.avatar } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/google', loginLimiter, async (req, res) => {
  try {
    if (!User.db || User.db.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available. Please install MongoDB.' });
    }
    const { code, codeVerifier } = req.body || {};
    let credential = req.body?.credential;
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: 'Google sign-in is unavailable.' });

    // Existing clients can still present an ID token. Popup codes are single-use
    // and require a trusted browser origin and the GIS anti-CSRF header.
    if (code !== undefined) {
      const origin = req.get('Origin');
      const origins = new Set([
        'https://make-chat.vercel.app',
        ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173']),
        ...(process.env.FRONTEND_URL || '').split(',').map(url => url.trim().replace(/\/+$/, '')).filter(Boolean),
      ]);
      if (!origins.has(origin) || req.get('X-Requested-With') !== 'XmlHttpRequest')
        return res.status(403).json({ error: 'Open MakeChat at its configured address to sign in.' });
      if (typeof code !== 'string' || !code || code.length > 4096 || credential !== undefined)
        return res.status(400).json({ error: 'Invalid Google sign-in request.' });
      if (!process.env.GOOGLE_CLIENT_SECRET)
        return res.status(503).json({ error: 'Google sign-in is not configured on the server.' });
      const redirect = codeVerifier !== undefined;
      if (redirect && (typeof codeVerifier !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(codeVerifier)))
        return res.status(400).json({ error: 'Invalid sign-in verifier.' });
      try {
        const client = new OAuth2Client({
          clientId,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          redirectUri: redirect ? origin + '/auth/google/callback' : origin,
        });
        const { tokens } = await client.getToken(redirect ? { code, codeVerifier } : code);
        credential = tokens.id_token;
      } catch (err) {
        const reason = err.response?.data?.error;
        if (reason === 'invalid_grant')
          return res.status(401).json({ error: 'Google sign-in expired. Please try again.' });
        return res.status(503).json({ error: 'Google sign-in is unavailable. Please try again later.' });
      }
    }
    if (typeof credential !== 'string' || !credential || credential.length > 16000)
      return res.status(400).json({ error: 'A Google credential is required.' });
    let profile;
    try {
      const ticket = await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
      profile = ticket.getPayload();
    } catch {
      return res.status(401).json({ error: 'Google sign-in could not be verified. Please retry.' });
    }
    if (!profile?.sub || !profile.email || !profile.email_verified)
      return res.status(401).json({ error: 'A verified Google account is required.' });
    const { email, name = email, picture: avatar, sub: googleId } = profile;
    let user = await User.findOne({ googleId });
    if (!user) {
      user = await User.findOne({ email });
      if (user && (user.googleId || (!profile.hd && !email.toLowerCase().endsWith('@gmail.com'))))
        return res.status(409).json({ error: 'Please sign in with the original method for this email.' });
    }
    let isNewUser = false;
    if (!user) {
      user = new User({ email, name, avatar, googleId });
      await user.save();
      isNewUser = true;
    } else if (!user.googleId) {
      user.googleId = googleId;
      if (avatar) user.avatar = avatar;
      await user.save();
    }

    if (isNewUser) {
      try {
        await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'accept': 'application/json',
            'api-key': process.env.BREVO_API_KEY,
            'content-type': 'application/json'
          },
          body: JSON.stringify({
            sender: { name: 'MakeChat', email: 'scatchotp@gmail.com' },
            to: [{ email, name: user.name }],
            subject: 'Welcome to MakeChat!',
            htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to MakeChat!</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0B0C10; color: #ffffff; -webkit-font-smoothing: antialiased;">
  <div style="background-color: #0B0C10; background-image: radial-gradient(circle at top center, rgba(37, 99, 235, 0.15) 0%, rgba(11, 12, 16, 0) 60%); padding: 40px 10px; width: 100%; box-sizing: border-box;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table cellpadding="0" cellspacing="0" border="0" style="max-width: 500px; width: 100%; background-color: #121319; border: 1px solid rgba(255,255,255,0.08); border-radius: 20px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); overflow: hidden;">
            <tr>
              <td style="height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent); font-size: 1px; line-height: 1px;">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding: 32px 20px;">
                <div style="margin-bottom: 24px;">
                  <img src="https://res.cloudinary.com/durcxd0dn/image/upload/v1736683562/cropped_circle_image_no7c6p.png" alt="MakeChat Logo" style="width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1); padding: 4px; box-shadow: 0 0 20px rgba(255,255,255,0.05);">
                  <div style="font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px; margin-top: 16px;">MakeChat</div>
                </div>
                <div style="font-size: 22px; font-weight: 600; margin-bottom: 16px; color: #F9FAFB; letter-spacing: -0.3px;">Welcome aboard!</div>
                <div style="font-size: 15px; color: #9CA3AF; line-height: 1.6; margin-bottom: 32px;">
                  Hello <strong style="color: #ffffff;">${user.name}</strong>,<br><br>
                  We are thrilled to have you join MakeChat! You can now start chatting, connecting with others, and exploring our features.
                </div>
                <div style="font-size: 12px; color: #6B7280; margin-top: 48px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.06); line-height: 1.5;">
                  &copy; ${new Date().getFullYear()} MakeChat Intelligence.<br>
                  Automated welcome message.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
          })
        });
      } catch (emailError) {
        console.error('Failed to send welcome email:', emailError);
      }
    }

    const token = signSession(user._id);
    res.json({ token, user: { id: user._id, email: user.email, name: user.name, avatar: user.avatar } });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Send OTP
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check daily rate limit (max 3 per day)
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const dailyRequests = await RateLimit.countDocuments({
      email,
      type: 'FORGOT_PASSWORD',
      createdAt: { $gte: todayStart }
    });

    if (dailyRequests >= 3) {
      return res.status(429).json({ error: 'Maximum password reset requests (3) reached for today. Try again tomorrow.' });
    }

    // Check resend cooldown (1m 45s = 105000ms)
    const lastRequest = await RateLimit.findOne({ email, type: 'FORGOT_PASSWORD' }).sort({ createdAt: -1 });
    if (lastRequest && (Date.now() - new Date(lastRequest.createdAt).getTime() < 105000)) {
      return res.status(429).json({ error: 'Please wait 1m 45s before requesting another OTP.' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Save OTP to db
    await OTP.findOneAndDelete({ email }); // remove old ones
    await OTP.create({ email, otp, attempts: 0 });

    // Record rate limit
    await RateLimit.create({ email, type: 'FORGOT_PASSWORD' });

    // Send via Brevo API
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'MakeChat', email: 'scatchotp@gmail.com' },
        to: [{ email, name: user.name }],
        subject: 'Your MakeChat Password Reset OTP',
        htmlContent: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>MakeChat Password Reset</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0B0C10; color: #ffffff; -webkit-font-smoothing: antialiased;">
  <div style="background-color: #0B0C10; background-image: radial-gradient(circle at top center, rgba(245, 158, 11, 0.15) 0%, rgba(11, 12, 16, 0) 60%); padding: 40px 10px; width: 100%; box-sizing: border-box;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table cellpadding="0" cellspacing="0" border="0" style="max-width: 500px; width: 100%; background-color: #121319; border: 1px solid rgba(255,255,255,0.08); border-radius: 20px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); overflow: hidden;">
            <tr>
              <td style="height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent); font-size: 1px; line-height: 1px;">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding: 32px 20px;">
                <div style="margin-bottom: 24px;">
                  <img src="https://res.cloudinary.com/durcxd0dn/image/upload/v1764748775/cropped_circle_image_no7c6p.png" alt="MakeChat Logo" style="width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1); padding: 4px; box-shadow: 0 0 20px rgba(255,255,255,0.05);">
                  <div style="font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px; margin-top: 16px;">MakeChat</div>
                </div>
                <div style="font-size: 22px; font-weight: 600; margin-bottom: 16px; color: #F9FAFB; letter-spacing: -0.3px;">Authentication Required</div>
                <div style="font-size: 15px; color: #9CA3AF; line-height: 1.6; margin-bottom: 32px;">
                  Hello <strong style="color: #ffffff;">${user.name}</strong>,<br><br>
                  A request was made to reset your MakeChat password. Use the secure code below to verify your identity.
                </div>
                <div style="background-color: #0A0A0C; background-image: linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0) 100%); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 16px; padding: 24px 16px; margin-bottom: 32px; box-shadow: inset 0 0 30px rgba(245, 158, 11, 0.05);">
                  <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #FCD34D; font-weight: 600; margin-bottom: 16px; opacity: 0.9;">Verification Code</div>
                  <div style="font-size: 32px; font-weight: 700; color: #F59E0B; letter-spacing: 8px; margin: 0; font-family: 'Courier New', Courier, monospace; text-shadow: 0 0 20px rgba(245, 158, 11, 0.4);">${otp}</div>
                </div>
                <div style="font-size: 14px; color: #9CA3AF; line-height: 1.6; margin-bottom: 0;">
                  This code expires in <strong style="color: #ffffff;">5 minutes</strong>.<br>
                  If you didn't initiate this request, your account is safe and you can safely ignore this email.
                </div>
                <div style="font-size: 12px; color: #6B7280; margin-top: 48px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.06); line-height: 1.5;">
                  &copy; ${new Date().getFullYear()} MakeChat Intelligence.<br>
                  Automated security message. Do not reply.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Brevo API Error:', errorData);
      return res.status(500).json({ error: 'Failed to send email' });
    }

    res.json({ message: 'OTP sent successfully' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || typeof email !== 'string' || !otp || typeof otp !== 'string') {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }
    const otpRecord = await OTP.findOne({ email: email.toLowerCase().trim() });
    
    if (!otpRecord) {
      return res.status(400).json({ error: 'OTP expired or not found. Please request a new one.' });
    }

    if (otpRecord.attempts >= 3) {
      await OTP.findOneAndDelete({ email: email.toLowerCase().trim() });
      return res.status(429).json({ error: 'Maximum OTP verification attempts reached. Please request a new OTP.' });
    }

    if (otpRecord.otp !== otp) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const attemptsLeft = 3 - otpRecord.attempts;
      return res.status(400).json({ 
        error: `Invalid OTP. You have ${attemptsLeft} attempt(s) left.`,
        attemptsLeft 
      });
    }

    // Mark OTP as verified to prevent replay attacks
    otpRecord.verified = true;
    await otpRecord.save();

    res.json({ message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Reset Password
router.post('/reset-password', async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || typeof email !== 'string' || !otp || typeof otp !== 'string' || !newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'All fields are required' });
    }
    
    const cleanEmail = email.toLowerCase().trim();
    
    // Verify OTP again just in case
    const otpRecord = await OTP.findOne({ email: cleanEmail });
    if (!otpRecord) {
      return res.status(400).json({ error: 'OTP expired or not found' });
    }
    
    if (otpRecord.attempts >= 3) {
      await OTP.findOneAndDelete({ email: cleanEmail });
      return res.status(429).json({ error: 'Too many attempts. Please request a new OTP.' });
    }
    
    if (otpRecord.otp !== otp) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const attemptsLeft = 3 - otpRecord.attempts;
      return res.status(400).json({ error: `Invalid OTP. ${attemptsLeft} attempt(s) left.` });
    }

    if (!otpRecord.verified) {
      return res.status(400).json({ error: 'OTP has not been verified. Please verify first.' });
    }

    // Validate password strength
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (!/[A-Z]/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must contain at least one uppercase letter' });
    }
    if (!/[a-z]/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must contain at least one lowercase letter' });
    }
    if (!/[0-9]/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must contain at least one number' });
    }
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must contain at least one special character' });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    user.password = newPassword;
    await user.save();

    // Delete OTP after successful reset
    await OTP.deleteOne({ email: cleanEmail });

    res.json({ message: 'Password reset successful' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
