// auth.js

// This script handles Firebase authentication for the login page.
// It supports both user sign-up and login.

document.addEventListener('DOMContentLoaded', () => {
    const auth = firebase.auth();

    // Redirect if user is already logged in
    auth.onAuthStateChanged(user => {
        if (user) {
            window.location.href = 'index.html';
        }
    });

    const form = document.getElementById('authForm');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const errorMessage = document.getElementById('error-message');
    
    const formTitle = document.getElementById('formTitle');
    const submitBtn = document.getElementById('submitBtn');
    const authToggle = document.getElementById('authToggle');
    const authToggleText = document.querySelector('.auth-toggle-text');

    let isLogin = true;

    // Toggle between Login and Sign Up mode
    authToggle.addEventListener('click', (e) => {
        e.preventDefault();
        isLogin = !isLogin;

        formTitle.textContent = isLogin ? 'Login' : 'Sign Up';
        submitBtn.textContent = isLogin ? 'Login' : 'Sign Up';
        authToggleText.innerHTML = isLogin 
            ? 'Need an account? <a href="#" id="authToggle">Sign Up</a>'
            : 'Already have an account? <a href="#" id="authToggle">Login</a>';
        
        // Re-attach listener to the new link
        document.getElementById('authToggle').addEventListener('click', arguments.callee);
    });


    form.addEventListener('submit', (e) => {
        e.preventDefault();
        errorMessage.textContent = '';
        errorMessage.style.display = 'none';

        const email = emailInput.value;
        const password = passwordInput.value;

        if (isLogin) {
            // Handle Login
            auth.signInWithEmailAndPassword(email, password)
                .then((userCredential) => {
                    // Signed in, redirect handled by onAuthStateChanged
                })
                .catch((error) => {
                    errorMessage.textContent = error.message;
                    errorMessage.style.display = 'block';
                });
        } else {
            // Handle Sign Up
            auth.createUserWithEmailAndPassword(email, password)
                .then((userCredential) => {
                    // Signed up, redirect handled by onAuthStateChanged
                    // You could also set up initial data for the new user here
                })
                .catch((error) => {
                    errorMessage.textContent = error.message;
                    errorMessage.style.display = 'block';
                });
        }
    });
});