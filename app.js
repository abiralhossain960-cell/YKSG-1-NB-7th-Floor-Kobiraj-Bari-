
import { auth, db } from "./firebase.js";

import {
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    collection,
    addDoc,
    getDocs,
    doc,
    getDoc,
    query,
    where,
    orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// GLOBAL DATA
let currentUser = null;
let isAdmin = false;
let students = [];

// ADMIN LOGIN
window.adminLogin = async function(email, password) {

    try {

        const result = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        const user = result.user;

        const adminRef = doc(db, "admins", user.uid);
        const adminSnap = await getDoc(adminRef);

        if (!adminSnap.exists() || adminSnap.data().role !== "admin") {

            await signOut(auth);

            alert("You are not an authorized Admin!");
            return;
        }

        alert("Admin Login Successful!");

    } catch(error) {

        alert("Login Error: " + error.message);

    }
};

// AUTHENTICATION CHECK
onAuthStateChanged(auth, async (user) => {

    currentUser = user;
    isAdmin = false;

    if(user) {

        try {

            const adminRef = doc(db, "admins", user.uid);
            const adminSnap = await getDoc(adminRef);

            if(adminSnap.exists() &&
               adminSnap.data().role === "admin") {

                isAdmin = true;
                console.log("Admin Verified");

            } else {

                console.log("Normal User");

            }

        } catch(error) {

            console.error("Admin Check Error:", error);

        }

    }

    await loadStudents();

});

// ADMIN LOGOUT
window.adminLogout = async function() {

    try {

        await signOut(auth);
        alert("Logged Out Successfully!");

    } catch(error) {

        alert(error.message);

    }

};

// ADD STUDENT
window.addStudent = async function(name, studentId, room, phone) {

    if(!currentUser || !isAdmin) {

        alert("Only Admin Can Add Students!");
        return;

    }

    if(!name || !studentId || !room) {

        alert("Please Fill Required Information!");
        return;

    }

    try {

        await addDoc(collection(db, "students"), {

            name: name,
            studentId: studentId,
            room: Number(room),
            phone: phone || "",
            createdAt: new Date().toISOString()

        });

        alert("Student Added Successfully!");

        await loadStudents();

    } catch(error) {

        alert("Error: " + error.message);

    }

};

// LOAD STUDENTS
window.loadStudents = async function() {

    try {

        const snapshot = await getDocs(
            collection(db, "students")
        );

        students = [];

        snapshot.forEach((item) => {

            students.push({

                id: item.id,
                ...item.data()

            });

        });

        displayStudents(students);

    } catch(error) {

        console.error("Loading Error:", error);

    }

};

// DISPLAY STUDENTS
window.displayStudents = function(data) {

    console.log("Students:", data);

    // Student UI will be connected in the next step.

};

// ROOM DETAILS
window.openRoom = function(roomNumber) {

    const roomStudents = students.filter(
        student => Number(student.room) === Number(roomNumber)
    );

    console.log("Room:", roomNumber);
    console.log("Students:", roomStudents);

    alert(
        "Room " + roomNumber +
        "\nTotal Students: " + roomStudents.length
    );

};

// SEARCH STUDENT
window.searchStudent = function() {

    const input = document.getElementById("searchInput");

    if(!input) return;

    const value = input.value.toLowerCase().trim();

    if(!value) {

        alert("Enter Student Name or ID!");
        return;

    }

    const result = students.filter(student =>

        (student.name || "").toLowerCase().includes(value) ||

        (student.studentId || "").toLowerCase().includes(value)

    );

    if(result.length === 0) {

        alert("No Student Found!");

    } else {

        console.log("Search Results:", result);

        alert(
            result.map(student =>
                student.name + " - Room " + student.room
            ).join("\n")
        );

    }

};

