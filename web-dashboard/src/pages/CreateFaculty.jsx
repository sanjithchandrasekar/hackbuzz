import React, { useState } from 'react';
import './Dashboard.css';
import API_BASE from '../config/api';

const CreateFaculty = ({ onNavigate }) => {
    // fields: name, id, email, department
    const [formData, setFormData] = useState({
        name: '',
        facultyId: '',
        email: '',
        department: ''
    });

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        
        try {
            console.log(`Submitting to ${API_BASE}/faculty`, formData);
            const response = await fetch(`${API_BASE}/faculty`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(formData),
            });

            const data = await response.json();

            if (data.success) {
                alert('Faculty Profile Created Successfully!');
                // Reset form
                setFormData({
                    name: '',
                    facultyId: '',
                    email: '',
                    department: ''
                });
            } else {
                alert(`Error: ${data.error}`);
            }
        } catch (error) {
            console.error('Submission error:', error);
            alert('Failed to connect to the server.');
        }
    };

    return (
        <div className="form-container">
            <h2 className="page-title">Create New Faculty Profile</h2>
            <form onSubmit={handleSubmit}>
                <div className="form-grid">
                    <div className="form-group">
                        <label className="form-label">Full Name</label>
                        <input
                            type="text"
                            name="name"
                            className="form-input"
                            value={formData.name}
                            onChange={handleChange}
                            placeholder="e.g. Dr. Ramesh Kumar"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label">Faculty ID</label>
                        <input
                            type="text"
                            name="facultyId"
                            className="form-input"
                            value={formData.facultyId}
                            onChange={handleChange}
                            placeholder="e.g. FAC101"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label">Email Address</label>
                        <input
                            type="email"
                            name="email"
                            className="form-input"
                            value={formData.email}
                            onChange={handleChange}
                            placeholder="faculty@college.edu"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label">Department</label>
                        <select
                            name="department"
                            className="form-input"
                            value={formData.department}
                            onChange={handleChange}
                            required
                        >
                            <option value="">Select Department</option>
                            <option value="CSE">Computer Science</option>
                            <option value="IT">Information Technology</option>
                            <option value="ECE">Electronics & Communication</option>
                            <option value="MECH">Mechanical</option>
                            <option value="CIVIL">Civil</option>
                        </select>
                    </div>
                </div>

                <div className="form-actions">
                    <button type="submit" className="role-btn">
                        Create Profile
                    </button>
                    <button className="back-home-btn" onClick={() => onNavigate('home')}>
                        ← Back to Home
                    </button>                    
                </div>
            </form>
        </div>
    );
};

export default CreateFaculty;
