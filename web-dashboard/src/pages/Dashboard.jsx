import React, { useState } from 'react';
import './Dashboard.css';
import CreateStudent from './CreateStudent';
import CreateFaculty from './CreateFaculty';

const Dashboard = ({ onNavigate }) => {
    // Current active tab - defaults to 'student' creation as requested
    const [activeTab, setActiveTab] = useState('student');

    return (
        <div className="dashboard">
            {/* Header with Navigation */}
            <header className="dashboard-header">
                <div className="header-title">
                    <button className="back-home-btn" onClick={() => onNavigate('home')}>
                        ← Back to Home
                    </button>
                    <h1>Admin Console</h1>
                </div>
                <div className="header-nav">
                    <button
                        className={`nav-btn ${activeTab === 'student' ? 'active' : ''}`}
                        onClick={() => setActiveTab('student')}
                    >
                        New Student
                    </button>
                    <button
                        className={`nav-btn ${activeTab === 'faculty' ? 'active' : ''}`}
                        onClick={() => setActiveTab('faculty')}
                    >
                        New Faculty
                    </button>
                </div>
            </header>

            {/* Content Area */}
            <main className="dashboard-content">
                {activeTab === 'student' && <CreateStudent />}
                {activeTab === 'faculty' && <CreateFaculty />}
            </main>
        </div>
    );
};

export default Dashboard;
