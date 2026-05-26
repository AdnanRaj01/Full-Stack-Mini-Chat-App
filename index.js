const express = require('express');
const app = express();

require('dotenv').config();

const port = 8080;
const path = require('path');
const mongoose = require('mongoose');
const methodOverride = require('method-override');

const Chat = require('./models/chat');
const User = require('./models/user');

const session = require('express-session');
const passport = require('passport');
const LocalStrategy = require('passport-local');
const flash = require('connect-flash');

const nodemailer = require('nodemailer');
const otpGenerator = require('otp-generator');



// ===============================
// BASIC MIDDLEWARE
// ===============================

app.use(methodOverride('_method'));

app.use(express.static(
    path.join(__dirname, 'public')
));

app.use(express.urlencoded({
    extended: true
}));

app.use(express.json());

app.set('view engine', 'ejs');

app.set(
    'views',
    path.join(__dirname, 'views')
);



// ===============================
// SESSION CONFIG
// ===============================

const sessionOptions = {

    secret: 'thisshouldbeabettersecret!',

    resave: false,

    saveUninitialized: false
};

app.use(session(sessionOptions));

app.use(flash());



// ===============================
// PASSPORT CONFIG
// ===============================

app.use(passport.initialize());

app.use(passport.session());

passport.use(
    new LocalStrategy(
        User.authenticate()
    )
);

passport.serializeUser(
    User.serializeUser()
);

passport.deserializeUser(
    User.deserializeUser()
);



// ===============================
// FLASH + CURRENT USER
// ===============================

app.use((req, res, next) => {

    res.locals.currentUser =
    req.user;

    res.locals.success =
    req.flash('success');

    res.locals.error =
    req.flash('error');

    next();
});



// ===============================
// NODEMAILER CONFIG
// ===============================

const transporter =
nodemailer.createTransport({

    service: 'gmail',

    auth: {

        user:
        process.env.EMAIL_USER,

        pass:
        process.env.EMAIL_PASS
    }
});



// ===============================
// MONGODB CONNECTION
// ===============================

main()
.then(() => {

    console.log(
        'Connected to MongoDB'
    );

})
.catch(err => console.log(err));

async function main() {

    await mongoose.connect(
        'mongodb://127.0.0.1:27017/mychatdatabase'
    );
}



// ===============================
// LOGIN CHECK MIDDLEWARE
// ===============================

function isLoggedIn(
    req,
    res,
    next
){

    if(req.isAuthenticated()){

        return next();
    }

    req.flash(
        'error',
        'Please login first'
    );

    res.redirect('/login');
}



// ===============================
// HOME ROUTE
// ===============================

app.get('/', (req, res) => {

    res.redirect('/login');
});



// ===============================
// SIGNUP ROUTES
// ===============================

app.get('/signup', (req, res) => {

    res.render('signup');
});

app.post('/signup', async (req, res) => {

    try{

        let {

            username,
            email,
            password

        } = req.body;

        let newUser = new User({

            username,
            email
        });

        await User.register(
            newUser,
            password
        );

        req.flash(
            'success',
            'Account created successfully!'
        );

        res.redirect('/login');

    }catch(err){

        console.log(err);

        req.flash(
            'error',
            err.message
        );

        res.redirect('/signup');
    }
});



// ===============================
// LOGIN ROUTES
// ===============================

app.get('/login', (req, res) => {

    res.render('login');
});

app.post(

    '/login',

    passport.authenticate(

        'local',

        {

            failureRedirect: '/login',

            failureFlash: true
        }
    ),

    (req, res) => {

        res.render(
            'login-success'
        );
    }
);



// ===============================
// LOGOUT ROUTE
// ===============================

app.get('/logout', (req, res) => {

    req.logout((err) => {

        if(err){

            console.log(err);
        }

        req.flash(

            'success',

            'Logged out successfully'
        );

        res.redirect('/login');
    });
});



// ===============================
// SECRET ROUTE
// ===============================

app.get(

    '/secret',

    isLoggedIn,

    (req, res) => {

        res.send(

            `<h1>
                Welcome ${req.user.username}
            </h1>

            <a href="/chats">
                Go To Chats
            </a>

            <br><br>

            <a href="/logout">
                Logout
            </a>`
        );
    }
);



// ===============================
// FORGOT PASSWORD PAGE
// ===============================

app.get(

    '/forgot-password',

    (req, res) => {

        res.render(
            'forgot-password'
        );
    }
);



// ===============================
// SEND OTP TO EMAIL
// ===============================

app.post(

    '/forgot-password',

    async (req, res) => {

        try{

            let { email } =
            req.body;

            let user =
            await User.findOne({
                email
            });

            if(!user){

                req.flash(

                    'error',

                    'Email not found'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            const otp =
            otpGenerator.generate(

                6,

                {

                    upperCaseAlphabets: false,

                    lowerCaseAlphabets: false,

                    specialChars: false
                }
            );

            user.otp = otp;

            user.otpExpiry =
            Date.now() + 300000;

            await user.save();

            await transporter.sendMail({

                from:
                process.env.EMAIL_USER,

                to: email,

                subject:
                'Password Reset OTP',

                html: `

                    <h2>
                        Your OTP Code
                    </h2>

                    <h1>
                        ${otp}
                    </h1>

                    <p>
                        OTP valid for
                        5 minutes
                    </p>
                `
            });

            res.render(

                'verify-otp',

                { email }
            );

        }catch(err){

            console.log(err);

            res.send(err.message);
        }
    }
);



// ===============================
// VERIFY OTP
// ===============================

app.post(

    '/verify-otp',

    async (req, res) => {

        try{

            let {

                email,
                otp

            } = req.body;

            let user =
            await User.findOne({
                email
            });

            if(!user){

                req.flash(

                    'error',

                    'User not found'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            if(user.otp !== otp){

                req.flash(

                    'error',

                    'Invalid OTP'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            if(user.otpExpiry < Date.now()){

                req.flash(

                    'error',

                    'OTP Expired'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            res.render(

                'reset-password',

                { email }
            );

        }catch(err){

            console.log(err);

            res.send(err.message);
        }
    }
);



// ===============================
// RESET PASSWORD
// ===============================

app.post(

    '/reset-password',

    async (req, res) => {

        try{

            let {

                email,
                password,
                confirmPassword

            } = req.body;

            if(
                password !==
                confirmPassword
            ){

                req.flash(

                    'error',

                    'Passwords do not match'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            let user =
            await User.findOne({
                email
            });

            if(!user){

                req.flash(

                    'error',

                    'User not found'
                );

                return res.redirect(
                    '/forgot-password'
                );
            }

            await user.setPassword(
                password
            );

            user.otp = undefined;

            user.otpExpiry = undefined;

            await user.save();

            req.flash(

                'success',

                'Password updated successfully'
            );

            res.redirect('/login');

        }catch(err){

            console.log(err);

            res.send(err.message);
        }
    }
);



// ===============================
// CHAT ROUTES
// ===============================

app.get(

    '/chats',

    isLoggedIn,

    async (req, res) => {

        try{

            let chats =
            await Chat.find();

            res.render(
                'index.ejs',
                { chats }
            );

        }catch(err){

            console.log(err);

            res.send(
                'Error loading chats'
            );
        }
    }
);



// ===============================
// NEW CHAT PAGE
// ===============================

app.get(

    '/chats/new',

    isLoggedIn,

    (req, res) => {

        res.render('new.ejs');
    }
);



// ===============================
// CREATE CHAT
// ===============================

app.post(

    '/chats',

    isLoggedIn,

    async (req, res) => {

        try{

            let {

                from,
                to,
                message

            } = req.body;

            let newChat =
            new Chat({

                from,
                to,
                message,

                created_at:
                new Date()
            });

            await newChat.save();

            res.redirect('/chats');

        }catch(err){

            console.log(err);

            res.send(
                'Error creating chat'
            );
        }
    }
);



// ===============================
// EDIT CHAT PAGE
// ===============================

app.get(

    '/chats/:id/edit',

    isLoggedIn,

    async (req, res) => {

        try{

            let chat =
            await Chat.findById(
                req.params.id
            );

            res.render(
                'edit.ejs',
                { chat }
            );

        }catch(err){

            console.log(err);

            res.send(
                'Error loading edit page'
            );
        }
    }
);



// ===============================
// UPDATE CHAT
// ===============================

app.put(

    '/chats/:id',

    isLoggedIn,

    async (req, res) => {

        try{

            let { id } =
            req.params;

            let {
                message: newMessage
            } = req.body;

            await Chat.findByIdAndUpdate(

                id,

                {
                    message: newMessage
                },

                {
                    runValidators: true,
                    new: true
                }
            );

            res.redirect('/chats');

        }catch(err){

            console.log(err);

            res.send(
                'Error updating chat'
            );
        }
    }
);



// ===============================
// DELETE CHAT
// ===============================

app.delete(

    '/chats/:id',

    isLoggedIn,

    async (req, res) => {

        try{

            let { id } =
            req.params;

            await Chat.findByIdAndDelete(id);

            res.redirect('/chats');

        }catch(err){

            console.log(err);

            res.send(
                'Error deleting chat'
            );
        }
    }
);



// ===============================
// SERVER
// ===============================

app.listen(port, () => {

    console.log(
        `Server is running on port ${port}`
    );
});