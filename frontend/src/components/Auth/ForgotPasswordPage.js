import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './AuthPages.css';

const ForgotPasswordPage = () => {
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);

    const API_BASE_URL = 'http://localhost:5000/api/auth';

    const handleSubmit = async (event) => {
        event.preventDefault();
        setLoading(true);
        setMessage('');

        try {
            const response = await fetch(`${API_BASE_URL}/forgot-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email }),
            });

            const data = await response.json();

            if (response.ok) {
                const successMessage = data.message || 'Check your email for a reset link.';
                toast.success(successMessage);
                setMessage(successMessage);
            } else {
                const errorMessage = data.message || 'Unable to send reset link.';
                toast.error(errorMessage);
                setMessage(errorMessage);
            }
        } catch (error) {
            console.error('Error requesting password reset:', error);
            toast.error('Network error. Please try again.');
            setMessage('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-form-card">
                <h2>Forgot Password</h2>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="email">Email Address</label>
                        <input
                            type="email"
                            id="email"
                            placeholder="Enter your email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>
                    <button type="submit" disabled={loading}>
                        {loading ? 'Sending...' : 'Send Reset Link'}
                    </button>
                </form>
                {message && <p className="form-message">{message}</p>}
                <p className="auth-link-text">
                    <Link to="/">Back to Login</Link>
                </p>
            </div>
            <ToastContainer />
        </div>
    );
};

export default ForgotPasswordPage;
