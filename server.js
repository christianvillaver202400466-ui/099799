/**
 * ============================================================
 * QUIZ SYSTEM MICROSERVICES - STACKBLITZ OPTIMIZED
 * ============================================================
 *
 * Single-port architecture optimized for StackBlitz.
 * All services run on ONE Express app at port 3000.
 *
 * HOW TO USE IN STACKBLITZ:
 * 1. Create new Node.js project
 * 2. Run: npm install express cors dotenv bcryptjs jsonwebtoken mongoose nodemailer
 * 3. Paste this into server.js
 * 4. Create .env file with your MongoDB Atlas URI
 * 5. Run: npm start
 *
 * SERVICES (all on port 3000):
 * - /api/auth     → Auth Service
 * - /api/quiz     → Quiz Service
 * - /api/notify   → Notification Service
 * - /             → API Gateway Dashboard
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(cors());

// ============================================================
// CONFIGURATION
// ============================================================
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'stackblitz-secret-key';
const MONGO_URI =
  process.env.MONGO_URI || 'mongodb://localhost:27017/quiz_system';

// ============================================================
// MONGOOSE SCHEMAS (MongoDB Atlas recommended for StackBlitz)
// ============================================================

// Connect to MongoDB (use Atlas for StackBlitz!)
mongoose
  .connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch((err) => console.log('❌ MongoDB Error:', err.message));

// User Schema
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});
const User = mongoose.model('User', userSchema);

// Quiz Schema
const quizSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  questions: [
    {
      question: String,
      options: [String],
      correctAnswer: Number,
    },
  ],
  createdBy: { type: String, default: 'admin' },
  createdAt: { type: Date, default: Date.now },
});
const Quiz = mongoose.model('Quiz', quizSchema);

// Result Schema
const resultSchema = new mongoose.Schema({
  userEmail: { type: String, required: true },
  quizId: { type: mongoose.Schema.Types.ObjectId, required: true },
  quizTitle: { type: String, required: true },
  score: { type: Number, required: true },
  totalQuestions: { type: Number, required: true },
  answers: [Number],
  submittedAt: { type: Date, default: Date.now },
});
const Result = mongoose.model('Result', resultSchema);

// ============================================================
// MIDDLEWARE
// ============================================================

// Verify JWT Token
const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token)
    return res.status(401).json({ error: 'Access denied. No token provided.' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid or expired token' });
  }
};

// ============================================================
// AUTH SERVICE ROUTES  (/api/auth)
// ============================================================

// REGISTER
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ email, password: hashedPassword, name });
    await user.save();

    res.status(201).json({
      message: 'User registered successfully!',
      user: { email, name },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// LOGIN
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'User not found' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ error: 'Wrong password' });

    const token = jwt.sign({ email: user.email, name: user.name }, JWT_SECRET, {
      expiresIn: '24h',
    });

    res.json({
      message: 'Login successful!',
      token,
      user: { email: user.email, name: user.name },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET PROFILE (Protected)
app.get('/api/auth/profile', verifyToken, async (req, res) => {
  try {
    const user = await User.findOne({ email: req.user.email }).select(
      '-password'
    );
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL USERS (Protected)
app.get('/api/auth/users', verifyToken, async (req, res) => {
  try {
    const users = await User.find().select('-password');
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================
// QUIZ SERVICE ROUTES  (/api/quiz)
// ============================================================

// CREATE QUIZ (Protected)
app.post('/api/quiz/quizzes', verifyToken, async (req, res) => {
  try {
    const { title, description, questions } = req.body;

    if (!title || !questions || questions.length === 0) {
      return res
        .status(400)
        .json({ error: 'Title and questions are required' });
    }

    const quiz = new Quiz({
      title,
      description,
      questions,
      createdBy: req.user.email,
    });

    await quiz.save();
    res.status(201).json({ message: 'Quiz created!', quiz });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL QUIZZES (Public)
app.get('/api/quiz/quizzes', async (req, res) => {
  try {
    const quizzes = await Quiz.find().select('-questions.correctAnswer');
    res.json(quizzes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET SINGLE QUIZ (Public - hides correct answers)
app.get('/api/quiz/quizzes/:id', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

    const quizWithoutAnswers = {
      ...quiz.toObject(),
      questions: quiz.questions.map((q) => ({
        question: q.question,
        options: q.options,
      })),
    };

    res.json(quizWithoutAnswers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// SUBMIT QUIZ (Protected - sends email notification)
app.post('/api/quiz/quizzes/:id/submit', verifyToken, async (req, res) => {
  try {
    const { answers } = req.body;
    const quiz = await Quiz.findById(req.params.id);

    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
    if (!answers || answers.length !== quiz.questions.length) {
      return res.status(400).json({ error: 'Please answer all questions' });
    }

    let score = 0;
    quiz.questions.forEach((q, index) => {
      if (answers[index] === q.correctAnswer) score++;
    });

    const totalQuestions = quiz.questions.length;
    const percentage = Math.round((score / totalQuestions) * 100);

    const result = new Result({
      userEmail: req.user.email,
      quizId: quiz._id,
      quizTitle: quiz.title,
      score,
      totalQuestions,
      answers,
    });
    await result.save();

    // Send email notification
    try {
      await sendQuizResultEmail(
        req.user.email,
        req.user.name,
        quiz.title,
        score,
        totalQuestions,
        percentage
      );
    } catch (emailErr) {
      console.log('Email notification skipped:', emailErr.message);
    }

    res.json({
      message: 'Quiz submitted!',
      score,
      totalQuestions,
      percentage,
      passed: percentage >= 60,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET MY RESULTS (Protected)
app.get('/api/quiz/my-results', verifyToken, async (req, res) => {
  try {
    const results = await Result.find({ userEmail: req.user.email }).sort({
      submittedAt: -1,
    });
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL RESULTS (Protected)
app.get('/api/quiz/results', verifyToken, async (req, res) => {
  try {
    const results = await Result.find().sort({ submittedAt: -1 });
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE QUIZ (Protected)
app.delete('/api/quiz/quizzes/:id', verifyToken, async (req, res) => {
  try {
    await Quiz.findByIdAndDelete(req.params.id);
    res.json({ message: 'Quiz deleted!' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================
// NOTIFICATION SERVICE ROUTES  (/api/notify)
// ============================================================

// Email transporter (use Mailtrap for testing in StackBlitz!)
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: process.env.EMAIL_PORT || 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER || 'your-email@gmail.com',
    pass: process.env.EMAIL_PASS || 'your-app-password',
  },
});

// Helper function to send quiz result email
async function sendQuizResultEmail(
  to,
  userName,
  quizTitle,
  score,
  totalQuestions,
  percentage
) {
  const html = `
         <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 10px;">
             <h2 style="color: #4CAF50;">🎉 Quiz Results</h2>
             <p>Hello ${userName || 'there'},</p>
             <p>You have completed the quiz: <strong>${quizTitle}</strong></p>
             <div style="background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 20px 0;">
                 <h3 style="margin: 0; color: #333;">Your Score</h3>
                 <p style="font-size: 24px; margin: 10px 0; color: #4CAF50;">
                     <strong>${score} / ${totalQuestions}</strong> (${percentage}%)
                 </p>
             </div>
             <p>Great job! Keep learning and improving.</p>
             <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
             <p style="color: #888; font-size: 12px;">This is an automated message from Quiz System.</p>
         </div>
     `;

  await transporter.sendMail({
    from: process.env.EMAIL_USER || 'Quiz System <noreply@quizsystem.com>',
    to,
    subject: `📝 Quiz Results: ${quizTitle}`,
    html,
  });
}

// SEND EMAIL
app.post('/api/notify/send-email', async (req, res) => {
  try {
    const { to, subject, text, html } = req.body;

    if (!to || !subject || !text) {
      return res
        .status(400)
        .json({ error: 'to, subject, and text are required' });
    }

    await transporter.sendMail({
      from: process.env.EMAIL_USER || 'Quiz System <noreply@quizsystem.com>',
      to,
      subject,
      text,
      html: html || text,
    });

    res.json({ message: 'Email sent successfully!' });
  } catch (error) {
    console.error('Email error:', error);
    res
      .status(500)
      .json({ error: 'Failed to send email', details: error.message });
  }
});

// SEND QUIZ RESULT EMAIL
app.post('/api/notify/send-quiz-result', async (req, res) => {
  try {
    const { to, userName, quizTitle, score, totalQuestions, percentage } =
      req.body;

    if (!to || !quizTitle || score === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    await sendQuizResultEmail(
      to,
      userName,
      quizTitle,
      score,
      totalQuestions,
      percentage
    );
    res.json({ message: 'Quiz result email sent!' });
  } catch (error) {
    console.error('Quiz email error:', error);
    res.status(500).json({ error: 'Failed to send quiz result email' });
  }
});

// HEALTH CHECK
app.get('/api/notify/health', (req, res) => {
  res.json({ status: 'Notification service is running' });
});

// ============================================================
// API GATEWAY DASHBOARD  (/)
// ============================================================

app.get('/', (req, res) => {
  res.json({
    message: '🚀 Quiz System Microservices - StackBlitz Edition',
    status: 'All services operational on single port',
    baseUrl: req.protocol + '://' + req.get('host'),
    services: {
      auth: '/api/auth',
      quiz: '/api/quiz',
      notification: '/api/notify',
    },
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        profile: 'GET /api/auth/profile (Bearer token required)',
        users: 'GET /api/auth/users (Bearer token required)',
      },
      quiz: {
        create: 'POST /api/quiz/quizzes (Bearer token required)',
        list: 'GET /api/quiz/quizzes',
        get: 'GET /api/quiz/quizzes/:id',
        submit: 'POST /api/quiz/quizzes/:id/submit (Bearer token required)',
        myResults: 'GET /api/quiz/my-results (Bearer token required)',
        allResults: 'GET /api/quiz/results (Bearer token required)',
        delete: 'DELETE /api/quiz/quizzes/:id (Bearer token required)',
      },
      notification: {
        sendEmail: 'POST /api/notify/send-email',
        sendQuizResult: 'POST /api/notify/send-quiz-result',
        health: 'GET /api/notify/health',
      },
    },
    setup: {
      step1: 'Register at /api/auth/register',
      step2: 'Login at /api/auth/login to get token',
      step3: 'Use Bearer token for protected routes',
      step4: 'Create quiz at POST /api/quiz/quizzes',
      step5: 'Submit quiz at POST /api/quiz/quizzes/:id/submit',
    },
  });
});

// ============================================================
// SEED DATA (Auto-create sample quiz on first run)
// ============================================================
async function seedData() {
  try {
    const count = await Quiz.countDocuments();
    if (count === 0) {
      const sampleQuiz = new Quiz({
        title: 'JavaScript Basics',
        description: 'Test your JavaScript knowledge with 5 questions!',
        questions: [
          {
            question: 'What is the output of typeof null?',
            options: ['"null"', '"undefined"', '"object"', '"number"'],
            correctAnswer: 2,
          },
          {
            question: 'Which method adds an element to the end of an array?',
            options: ['push()', 'pop()', 'shift()', 'unshift()'],
            correctAnswer: 0,
          },
          {
            question: 'What does JSON stand for?',
            options: [
              'JavaScript Object Notation',
              'Java Standard Object Network',
              'JavaScript Online Notation',
              'Java Source Object Notation',
            ],
            correctAnswer: 0,
          },
          {
            question: 'Which keyword declares a constant variable?',
            options: ['var', 'let', 'const', 'static'],
            correctAnswer: 2,
          },
          {
            question: 'What is the result of 2 + "2" in JavaScript?',
            options: ['4', '"22"', 'NaN', 'Error'],
            correctAnswer: 1,
          },
        ],
      });
      await sampleQuiz.save();
      console.log('✅ Sample quiz "JavaScript Basics" created!');
      console.log('   Answers: [2, 0, 0, 2, 1]');
    }
  } catch (err) {
    console.log('Seed error (non-critical):', err.message);
  }
}

// ============================================================
// START SERVER
// ============================================================
app.listen(PORT, () => {
  console.log('============================================');
  console.log(`🌐 Quiz System running on port ${PORT}`);
  console.log('============================================');
  console.log('Services:');
  console.log(`  🔐 Auth:        http://localhost:${PORT}/api/auth`);
  console.log(`  📝 Quiz:        http://localhost:${PORT}/api/quiz`);
  console.log(`  📧 Notify:      http://localhost:${PORT}/api/notify`);
  console.log(`  📊 Dashboard:   http://localhost:${PORT}/`);
  console.log('============================================');

  seedData();
});
