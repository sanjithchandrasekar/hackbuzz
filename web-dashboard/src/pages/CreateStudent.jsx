import React, { useState } from 'react';
import './Dashboard.css';
import API_BASE from '../config/api';

const CreateStudent = ({ onNavigate }) => {
    // fields: name, rollnumber, email, department, year, class, section
    const [formData, setFormData] = useState({
        name: '',
        rollNumber: '',
        email: '',
        department: '',
        year: '',
        class: '',
        section: ''
    });

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        try {
            console.log(`Submitting to ${API_BASE}/students`, formData);
            const response = await fetch(`${API_BASE}/students`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(formData),
            });

            const data = await response.json();

            if (data.success) {
                alert('Student Profile Created Successfully!');
                // Reset form
                setFormData({
                    name: '',
                    rollNumber: '',
                    email: '',
                    department: '',
                    year: '',
                    class: '',
                    section: ''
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
            <h2 className="page-title">Create New Student Profile</h2>
            <form onSubmit={handleSubmit}>
                    <div className="form-row row-1">
                        <div className="form-group">
                            <label className="form-label">Full Name</label>
                            <input
                                type="text"
                                name="name"
                                className="form-input"
                                value={formData.name}
                                onChange={handleChange}
                                placeholder="e.g. Shanjay Mohanraj"
                                required
                            />
                        </div>
                        <div className="form-group">
                        <label className="form-label">Roll Number</label>
                        <input
                            type="text"
                            name="rollNumber"
                            className="form-input"
                            value={formData.rollNumber}
                            onChange={handleChange}
                            placeholder="e.g. 24CSR215"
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
                            placeholder="student@example.com"
                            required
                        />
                    </div>
                </div>
                <div className="form-row row-2">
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
                    <div className="form-group">
                        <label className="form-label">Year</label>
                        <select
                            name="year"
                            className="form-input"
                            value={formData.year}
                            onChange={handleChange}
                            required
                        >
                            <option value="">Select Year</option>
                            <option value="I">I Year</option>
                            <option value="II">II Year</option>
                            <option value="III">III Year</option>
                            <option value="IV">IV Year</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label className="form-label">Class</label>
                        <input
                            type="text"
                            name="class"
                            className="form-input"
                            value={formData.class}
                            onChange={handleChange}
                            placeholder="e.g. B.Tech CSE"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label">Section</label>
                        <input
                            type="text"
                            name="section"
                            className="form-input"
                            value={formData.section}
                            onChange={handleChange}
                            placeholder="e.g. A"
                            required
                        />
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

export default CreateStudent;
