// Node.js Backend Server - server.js
// This server uses Express to handle API requests and stores data in data.json.

const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 4000;
const DATA_FILE = path.join(__dirname, 'data.json');

// Middleware
app.use(bodyParser.json());
// Enable CORS for the frontend files to communicate with the backend
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*'); // Allows all origins
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});
// Serve static frontend files
app.use(express.static(__dirname)); 

// --- Data Persistence Functions ---

const readData = () => {
    try {
        const data = fs.readFileSync(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error('Error reading data file:', error.message);
        // If file doesn't exist or is invalid, return default structure
        return { users: [], transactions: [] }; 
    }
};

const writeData = (data) => {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('Error writing data file:', error.message);
    }
};

// --- Authentication Middleware (for a simple check) ---
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    // In a real app, this would validate a JWT. Here, we'll just check for a simple token simulation.
    if (authHeader && authHeader.startsWith('Bearer ')) {
        req.userId = authHeader.split(' ')[1]; // The token is the userId for simplicity
        next();
    } else {
        res.status(401).send({ message: 'Access Denied: No Token Provided' });
    }
};

const adminGate = (req, res, next) => {
    const data = readData();
    const user = data.users.find(u => u.id === req.userId);
    if (user && user.userType === 'admin') {
        next();
    } else {
        res.status(403).send({ message: 'Access Denied: Admin Required' });
    }
};

// --- API Endpoints ---

// 1. User Registration
app.post('/api/register', (req, res) => {
    const { email, password, username } = req.body;
    const data = readData();

    if (data.users.some(u => u.email === email)) {
        return res.status(400).json({ success: false, message: 'User already exists.' });
    }

    const newUser = {
        id: uuidv4(),
        email,
        password, // NOTE: Use hashing (e.g., bcrypt) in a production app!
        username,
        userType: 'user',
        status: 'pending', // Requires admin approval
        balance: 0.00,
        createdAt: new Date().toISOString(),
    };

    data.users.push(newUser);
    writeData(data);

    res.json({ success: true, message: 'Registration successful. Waiting for admin approval.', userId: newUser.id });
});

// 2. User Login
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    const data = readData();

    const user = data.users.find(u => u.email === email && u.password === password);

    if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    if (user.status !== 'approved' && user.userType !== 'admin') {
        return res.status(403).json({ success: false, message: 'Account is pending approval.' });
    }
    
    // Simulate a simple token (using userId as the token for this demo)
    const token = user.id; 

    res.json({ 
        success: true, 
        message: 'Login successful.', 
        token, 
        userType: user.userType,
        username: user.username,
        userId: user.id
    });
});

// 3. & 4. & 5. Admin Dashboard Data & Approval & Balance Edit
app.get('/api/admin/data', authenticateToken, adminGate, (req, res) => {
    const data = readData();
    // Only send essential user data to admin dashboard
    const users = data.users.map(({ password, ...user }) => user); 
    res.json({ 
        users, 
        transactions: data.transactions.sort((a, b) => new Date(b.date) - new Date(a.date)) 
    });
});

// 5. Admin: Approve New User
app.post('/api/admin/approve-user', authenticateToken, adminGate, (req, res) => {
    const { userId } = req.body;
    const data = readData();

    const userIndex = data.users.findIndex(u => u.id === userId);

    if (userIndex === -1) {
        return res.status(404).json({ success: false, message: 'User not found.' });
    }

    data.users[userIndex].status = 'approved';
    writeData(data);

    res.json({ success: true, message: 'User approved.', user: data.users[userIndex] });
});

// 4. Admin: Edit Balance
app.post('/api/admin/update-balance', authenticateToken, adminGate, (req, res) => {
    const { userId, newBalance } = req.body;
    const data = readData();
    const balance = parseFloat(newBalance);

    if (isNaN(balance) || balance < 0) {
        return res.status(400).json({ success: false, message: 'Invalid balance amount.' });
    }

    const userIndex = data.users.findIndex(u => u.id === userId);

    if (userIndex === -1) {
        return res.status(404).json({ success: false, message: 'User not found.' });
    }

    data.users[userIndex].balance = balance;
    writeData(data);

    res.json({ success: true, message: 'Balance updated.', user: data.users[userIndex] });
});

// 6. User: Create Transaction (Deposit/Buy)
app.post('/api/user/transaction', authenticateToken, (req, res) => {
    const { type, amount } = req.body;
    const userId = req.userId;
    const data = readData();
    const value = parseFloat(amount);

    if (isNaN(value) || value <= 0 || !['deposit', 'buy'].includes(type)) {
        return res.status(400).json({ success: false, message: 'Invalid transaction data.' });
    }
    
    const user = data.users.find(u => u.id === userId);

    if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const newTransaction = {
        id: uuidv4(),
        userId,
        type, // 'deposit' or 'buy'
        amount: value,
        status: 'pending', // Requires admin approval
        date: new Date().toISOString(),
    };

    data.transactions.push(newTransaction);
    writeData(data);

    res.json({ success: true, message: 'Transaction submitted for approval.', transaction: newTransaction });
});

// 6. & 4. User Dashboard Data (Balance and Transactions)
app.get('/api/user/data', authenticateToken, (req, res) => {
    const userId = req.userId;
    const data = readData();
    
    const user = data.users.find(u => u.id === userId);
    
    if (!user) {
        return res.status(44).json({ success: false, message: 'User not found.' });
    }
    
    // Filter transactions for the logged-in user
    const userTransactions = data.transactions
        .filter(t => t.userId === userId)
        .sort((a, b) => new Date(b.date) - new Date(a.date)); // Sort by newest first

    res.json({
        success: true,
        username: user.username,
        balance: user.balance,
        transactions: userTransactions
    });
});

// 6. Admin: Approve Transaction
app.post('/api/admin/approve-transaction', authenticateToken, adminGate, (req, res) => {
    const { transactionId } = req.body;
    const data = readData();

    const transactionIndex = data.transactions.findIndex(t => t.id === transactionId);

    if (transactionIndex === -1) {
        return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    let transaction = data.transactions[transactionIndex];

    if (transaction.status === 'complete') {
        return res.status(400).json({ success: false, message: 'Transaction already complete.' });
    }

    const userIndex = data.users.findIndex(u => u.id === transaction.userId);
    if (userIndex === -1) {
        return res.status(44).json({ success: false, message: 'User for transaction not found.' });
    }
    
    const user = data.users[userIndex];

    // Apply balance change only on approval
    if (transaction.type === 'deposit') {
        user.balance += transaction.amount;
    } else if (transaction.type === 'buy') {
        // Simple check to prevent negative balance, though usually 'buy' would involve locked funds
        if (user.balance < transaction.amount) {
            return res.status(400).json({ success: false, message: 'Insufficient balance to approve transaction.' });
        }
        user.balance -= transaction.amount;
    }
    
    transaction.status = 'complete';
    transaction.approvedAt = new Date().toISOString();

    data.transactions[transactionIndex] = transaction;
    data.users[userIndex] = user;

    writeData(data);

    res.json({ success: true, message: 'Transaction approved and balance updated.', transaction, user });
});

// ---
// NEW: 7. User Password Reset
// This endpoint is called by forgot_password.html
// ---
app.post('/api/reset-password', (req, res) => {
    const { email, newPassword } = req.body;

    // Basic validation
    if (!email || !newPassword) {
        return res.status(400).json({ success: false, message: 'Email and new password are required.' });
    }

    if (newPassword.length < 8) {
         return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    const data = readData();

    // Find the user by their email
    const userIndex = data.users.findIndex(u => u.email === email);

    if (userIndex === -1) {
        // User not found
        return res.status(404).json({ success: false, message: 'User with that email was not found.' });
    }

    // User found, update their password
    // WARNING: Storing plain text password! Use bcrypt in production.
    data.users[userIndex].password = newPassword;

    // Save the updated data
    writeData(data);

    // Send a success response
    res.json({ success: true, message: 'Password has been updated successfully.' });
});


// Start Server
app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
    // Check if data.json exists, if not, create it with initial admin user.
    if (!fs.existsSync(DATA_FILE)) {
        const initialData = {
             "users": [
                {
                    "id": "admin-demo-123",
                    "email": "admin@example.com",
                    "password": "adminpassword",
                    "username": "Admin User",
                    "userType": "admin",
                    "status": "approved",
                    "balance": 100000.00
                },
                {
                    "id": "user-demo-456",
                    "email": "user@example.com",
                    "password": "userpassword",
                    "username": "Demo User",
                    "userType": "user",
                    "status": "approved",
                    "balance": 5432.10
                }
             ],
             "transactions": []
        };
        writeData(initialData);
        console.log('Created initial data.json with a demo admin (admin@example.com / adminpassword) and user (user@example.com / userpassword).');
    }
});