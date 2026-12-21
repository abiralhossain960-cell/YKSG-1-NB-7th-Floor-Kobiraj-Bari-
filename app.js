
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
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ELEMENTS
const loginForm = document.getElementById("loginForm");
const studentForm = document.getElementById("studentForm");
const loginArea = document.getElementById("loginArea");
const adminArea = document.getElementById("adminArea");
const loginMessage = document.getElementById("loginMessage");
const authStatus = document.getElementById("authStatus");
const studentList = document.getElementById("studentList");
const studentHeading = document.getElementById("studentHeading");
const searchInput = document.getElementById("searchInput");

let currentUser = null;
let isAdmin = false;
let students = [];
let selectedRoom = null;

// SAFE HTML TEXT
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// CREATE ROOMS
const roomsContainer = document.getElementById("rooms");

for (let i = 1; i <= 16; i++) {
    const room = document.createElement("div");
    room.className = "room";
    room.dataset.room = i;

    room.innerHTML = `
        <div class="room-icon">
            <i class="fa-solid fa-bed"></i>
        </div>
        <div class="room-info">
            <h3>Room ${i}</h3>
            <p id="roomCount${i}">0 Students</p>
        </div>
        <div class="room-arrow">
            <i class="fa-solid fa-arrow-right"></i>
        </div>
    `;

    room.addEventListener("click", () => showRoom(i));
    roomsContainer.appendChild(room);
}

// DARK / LIGHT MODE
document.getElementById("themeButton").addEventListener("click", () => {
    document.body.classList.toggle("light");

    const light = document.body.classList.contains("light");

    document.getElementById("themeText").textContent =
        light ? "Dark Mode" : "Light Mode";
});

// ADMIN LOGIN
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("adminEmail").value.trim();
    const password = document.getElementById("adminPassword").value;

    loginMessage.textContent = "Checking administrator account...";

    try {
        await signInWithEmailAndPassword(auth, email, password);
        loginMessage.textContent = "Checking admin permission...";
    } catch (error) {
        loginMessage.textContent = "Login failed: " + error.message;
    }
});

// AUTHENTICATION AND ADMIN VERIFICATION
onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    isAdmin = false;

    if (!user) {
        loginArea.classList.remove("hidden");
        adminArea.classList.add("hidden");
        authStatus.textContent = "Guest";
        loginMessage.textContent = "";
        await loadStudents();
        return;
    }

    try {
        const adminRef = doc(db, "admins", user.uid);
        const adminSnap = await getDoc(adminRef);

        if (adminSnap.exists() &&
            adminSnap.data().role === "admin") {

            isAdmin = true;
            loginArea.classList.add("hidden");
            adminArea.classList.remove("hidden");
            authStatus.textContent = "Administrator";
            loginMessage.textContent = "Admin access verified.";

        } else {
            loginMessage.textContent =
                "This account does not have admin permission.";

            await signOut(auth);
            return;
        }

        await loadStudents();

    } catch (error) {
        loginMessage.textContent =
            "Permission check failed: " + error.message;
    }
});

// ADMIN LOGOUT
document.getElementById("logoutButton").addEventListener("click", async () => {
    try {
        await signOut(auth);
        alert("Logged out successfully.");
    } catch (error) {
        alert(error.message);
    }
});

// ADD STUDENT
studentForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || !isAdmin) {
        alert("Only administrators can add students.");
        return;
    }

    const name = document.getElementById("studentName").value.trim();
    const studentId = document.getElementById("studentId").value.trim();
    const room = Number(document.getElementById("studentRoom").value);
    const phone = document.getElementById("studentPhone").value.trim();

    if (!name || !studentId || room < 1 || room > 16) {
        alert("Please enter valid student information.");
        return;
    }

    if (students.some(student =>
        String(student.studentId).toLowerCase() === studentId.toLowerCase()
    )) {
        alert("This Student ID already exists.");
        return;
    }

    try {
        await addDoc(collection(db, "students"), {
            name,
            studentId,
            room,
            phone,
            createdAt: serverTimestamp()
        });

        alert("Student added successfully!");
        studentForm.reset();
        await loadStudents();

    } catch (error) {
        alert("Could not add student: " + error.message);
    }
});

// LOAD STUDENTS FROM FIRESTORE
async function loadStudents() {
    try {
        const snapshot = await getDocs(collection(db, "students"));

        students = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        document.getElementById("totalStudents").textContent =
            students.length;

        updateRoomCounts();
        renderStudents(students);

    } catch (error) {
        studentList.innerHTML =
            '<p class="empty">Could not load student information. Check Firestore permissions.</p>';

        console.error("Student loading error:", error);
    }
}

// UPDATE ROOM COUNTS
function updateRoomCounts() {
    for (let i = 1; i <= 16; i++) {
        const count = students.filter(
            student => Number(student.room) === i
        ).length;

        document.getElementById(`roomCount${i}`).textContent =
            `${count} Students`;
    }
}

// DISPLAY STUDENTS
function renderStudents(data) {
    if (data.length === 0) {
        studentList.innerHTML =
            '<p class="empty">No students found.</p>';
        return;
    }

    studentList.innerHTML = data.map(student => `
        <div class="student-card">
            <h4>
                <i class="fa-solid fa-user"></i>
                ${escapeHTML(student.name)}
            </h4>
            <p>
                Student ID: ${escapeHTML(student.studentId)}<br>
                Room: ${escapeHTML(student.room)}<br>
                Phone: ${escapeHTML(student.phone || "Not provided")}
            </p>
        </div>
    `).join("");
}

// SHOW ROOM STUDENTS
function showRoom(roomNumber) {
    selectedRoom = roomNumber;

    document.querySelectorAll(".room").forEach(room => {
        room.classList.toggle(
            "selected",
            Number(room.dataset.room) === roomNumber
        );
    });

    const result = students.filter(
        student => Number(student.room) === roomNumber
    );

    studentHeading.textContent = `Room ${roomNumber} Students`;
    searchInput.value = "";
    renderStudents(result);

    document.getElementById("studentList").scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// SEARCH STUDENTS
function searchStudents() {
    const value = searchInput.value.trim().toLowerCase();

    selectedRoom = null;

    document.querySelectorAll(".room").forEach(room => {
        room.classList.remove("selected");
    });

    if (!value) {
        studentHeading.textContent = "All Students";
        renderStudents(students);
        return;
    }

    const result = students.filter(student =>
        String(student.name || "").toLowerCase().includes(value) ||
        String(student.studentId || "").toLowerCase().includes(value) ||
        String(student.room || "").includes(value)
    );

    studentHeading.textContent = "Search Results";
    renderStudents(result);
}

document.getElementById("searchButton").addEventListener(
    "click",
    searchStudents
);

searchInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        searchStudents();
    }
});
