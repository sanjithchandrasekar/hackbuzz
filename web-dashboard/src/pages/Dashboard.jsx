import React, { useState } from 'react';
import './Dashboard.css';
import CreateStudent from './CreateStudent';
import CreateFaculty from './CreateFaculty';

const Dashboard = ({ onNavigate }) => {
    // Current active tab - defaults to 'student' creation as requested
    const [activeTab, setActiveTab] = useState('student');

    return (
        <div className="home-page">
            <div className="home-overlay"></div>
            <div className="dashboard">
                {/* Header with Navigation */}
                <header className="dashboard-header">
                    <div className="header-title">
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
                        <button
                            className="back-home-btn"
                            onClick={() => onNavigate('home')}
                        >
                            Logout
                        </button>
                    </div>
                </header>

                {/* Content Area */}
                <main className="dashboard-content">
                    {activeTab === 'student' && <CreateStudent onNavigate={onNavigate} />}
                    {activeTab === 'faculty' && <CreateFaculty onNavigate={onNavigate} />}
                </main>
            </div>
        </div>
    );
};

export default Dashboard;
