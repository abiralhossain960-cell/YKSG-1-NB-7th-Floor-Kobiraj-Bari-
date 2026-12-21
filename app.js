
import { auth, db } from "./firebase.js";

import {
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    collection,
    getDocs,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// =====================================
// BASIC CONFIGURATION
// =====================================

const ROOMS = Array.from(
    { length: 16 },
    (_, i) => String(701 + i)
);

const MAX_STUDENTS_PER_ROOM = 4;

let currentUser = null;
let currentRole = null;
let managedRoom = null;

let students = [];
let roomNames = {};
let roomDescriptions = {};

const $ = (id) => document.getElementById(id);

// =====================================
// HELPER FUNCTIONS
// =====================================

function showMessage(id, message, success = false) {
    const element = $(id);
    if (!element) return;

    element.textContent = message;
    element.style.color = success ? "#22c55e" : "var(--gold)";
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function safeUrl(value = "") {
    try {
        const url = new URL(value);

        if (url.protocol === "https:" || url.protocol === "http:") {
            return url.href;
        }

        return "";
    } catch {
        return "";
    }
}

function setHidden(id, hidden) {
    const element = $(id);

    if (element) {
        element.classList.toggle("hidden", hidden);
    }
}

function normalizeRoom(room) {
    return String(room || "").trim();
}

function getRoomDisplay(room) {
    const number = normalizeRoom(room);
    const name = roomNames[number];

    return name ? `${name} (${number})` : `Room ${number}`;
}

function isAdmin() {
    return currentRole === "admin";
}

function isSubAdmin() {
    return currentRole === "subAdmin";
}

function canManageRoom(room) {
    const number = normalizeRoom(room);

    return isAdmin() ||
        (isSubAdmin() && number === managedRoom);
}

// =====================================
// ROOM INITIALIZATION
// =====================================

async function initializeRooms() {
    if (!isAdmin()) return;

    for (const room of ROOMS) {
        const roomRef = doc(db, "rooms", room);
        const roomSnap = await getDoc(roomRef);

        if (!roomSnap.exists()) {
            await setDoc(roomRef, {
                number: room,
                name: "",
                description: "",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
        }
    }
}

// =====================================
// LOAD ROOMS
// =====================================

async function loadRooms() {
    const snapshot = await getDocs(collection(db, "rooms"));

    roomNames = {};
    roomDescriptions = {};

    snapshot.forEach((document) => {
        const data = document.data();
        const room = document.id;

        roomNames[room] = data.name || "";
        roomDescriptions[room] = data.description || "";
    });

    populateRoomSelects();
    renderRooms();
}

function populateRoomSelects() {
    const managedSelect = $("managedRoomSelect");
    const studentSelect = $("studentRoom");

    if (managedSelect) {
        managedSelect.innerHTML = "";

        ROOMS.forEach((room) => {
            if (isSubAdmin() && room !== managedRoom) return;

            const option = document.createElement("option");
            option.value = room;
            option.textContent = getRoomDisplay(room);

            managedSelect.appendChild(option);
        });

        if (isSubAdmin()) {
            managedSelect.value = managedRoom;
            managedSelect.disabled = true;
        } else {
            managedSelect.disabled = false;
        }
    }

    if (studentSelect) {
        studentSelect.innerHTML = "";

        ROOMS.forEach((room) => {
            if (isSubAdmin() && room !== managedRoom) return;

            const option = document.createElement("option");
            option.value = room;
            option.textContent = getRoomDisplay(room);

            studentSelect.appendChild(option);
        });

        if (isSubAdmin()) {
            studentSelect.value = managedRoom;
            studentSelect.disabled = true;
        } else {
            studentSelect.disabled = false;
        }
    }

    if (isSubAdmin()) {
        loadSelectedRoomDetails();
    } else if (managedSelect && managedSelect.options.length) {
        managedSelect.value = managedSelect.options[0].value;
        loadSelectedRoomDetails();
    }
}

// =====================================
// RENDER ROOM CARDS
// =====================================

function renderRooms() {
    const container = $("rooms");

    if (!container) return;

    container.innerHTML = ROOMS.map((room) => {
        const count = students.filter(
            (student) => normalizeRoom(student.room) === room
        ).length;

        const roomName = roomNames[room];
        const description = roomDescriptions[room];

        return `
            <div class="room-card" data-room="${room}">
                <div class="room-icon">
                    <i class="fa-solid fa-door-open"></i>
                </div>

                <h3>${escapeHTML(roomName || `Room ${room}`)}</h3>

                <p>
                    ${escapeHTML(description || `Room Number: ${room}`)}
                </p>

                <p>
                    <i class="fa-solid fa-users"></i>
                    ${count}/${MAX_STUDENTS_PER_ROOM} Residents
                </p>

                <span class="room-status">
                    ${count >= MAX_STUDENTS_PER_ROOM ? "FULL" : "AVAILABLE"}
                </span>
            </div>
        `;
    }).join("");

    container.querySelectorAll(".room-card").forEach((card) => {
        card.addEventListener("click", () => {
            const room = card.dataset.room;

            if ($("searchInput")) {
                $("searchInput").value = room;
            }

            if ($("studentHeading")) {
                $("studentHeading").textContent = getRoomDisplay(room);
            }

            renderPublicStudents(room);

            $("search")?.scrollIntoView({
                behavior: "smooth"
            });
        });
    });

    if ($("totalRooms")) {
        $("totalRooms").textContent = ROOMS.length;
    }

    if ($("totalStudents")) {
        $("totalStudents").textContent = students.length;
    }
}

// =====================================
// LOAD STUDENTS
// =====================================

async function loadStudents() {
    const snapshot = await getDocs(collection(db, "students"));

    students = snapshot.docs.map((document) => ({
        id: document.id,
        ...document.data()
    }));

    renderPublicStudents();
    renderManagerStudents();
    renderRooms();

    if ($("totalStudents")) {
        $("totalStudents").textContent = students.length;
    }
}

// =====================================
// PUBLIC DIRECTORY LOADING
// =====================================

async function loadPublicDirectory() {
    try {
        await loadRooms();
    } catch (error) {
        console.error("Public room loading error:", error);
    }

    try {
        await loadStudents();
    } catch (error) {
        console.error("Public student loading error:", error);
    }
}

// =====================================
// PUBLIC STUDENT DIRECTORY
// =====================================

function renderPublicStudents(roomFilter = "") {
    const container = $("studentList");

    if (!container) return;

    const search = roomFilter ||
        ($("searchInput")?.value || "").trim().toLowerCase();

    const filtered = students.filter((student) => {
        const searchable = [
            student.name,
            student.studentId,
            student.department,
            student.room,
            getRoomDisplay(student.room)
        ].join(" ").toLowerCase();

        return searchable.includes(search);
    });

    if (!filtered.length) {
        container.innerHTML = `
            <p class="account-note">
                No student information found.
            </p>
        `;
        return;
    }

    container.innerHTML = filtered.map((student) => {
        const phone = escapeHTML(student.phone || "");
        const whatsapp = escapeHTML(student.whatsapp || "");
        const facebook = safeUrl(student.facebook || "");

        return `
            <div class="student-card">
                <h4>${escapeHTML(student.name || "Unknown")}</h4>

                <p>
                    <strong>Student ID:</strong>
                    ${escapeHTML(student.studentId || "N/A")}
                </p>

                <p>
                    <strong>Department:</strong>
                    ${escapeHTML(student.department || "N/A")}
                </p>

                <p>
                    <strong>Room:</strong>
                    ${escapeHTML(getRoomDisplay(student.room))}
                </p>

                ${phone ? `
                    <p>
                        <strong>Phone:</strong>
                        <a href="tel:${phone}">${phone}</a>
                    </p>
                ` : ""}

                ${whatsapp ? `
                    <p>
                        <strong>WhatsApp:</strong>
                        <a href="https://wa.me/${whatsapp.replace(/\D/g, "")}"
                           target="_blank" rel="noopener noreferrer">
                            ${whatsapp}
                        </a>
                    </p>
                ` : ""}

                ${facebook ? `
                    <p>
                        <strong>Facebook:</strong>
                        <a href="${escapeHTML(facebook)}"
                           target="_blank" rel="noopener noreferrer">
                            View Profile
                        </a>
                    </p>
                ` : ""}
            </div>
        `;
    }).join("");
}

// =====================================
// ROLE CHECK
// =====================================

async function checkUserRole(user) {
    const adminRef = doc(db, "admins", user.uid);
    const adminSnap = await getDoc(adminRef);

    if (
        adminSnap.exists() &&
        adminSnap.data().role === "admin"
    ) {
        currentRole = "admin";
        managedRoom = null;

        return true;
    }

    const managerRef = doc(db, "roomManagers", user.uid);
    const managerSnap = await getDoc(managerRef);

    if (managerSnap.exists()) {
        const data = managerSnap.data();

        if (
            data.role === "subAdmin" &&
            ROOMS.includes(normalizeRoom(data.room))
        ) {
            currentRole = "subAdmin";
            managedRoom = normalizeRoom(data.room);

            return true;
        }
    }

    currentRole = null;
    managedRoom = null;

    return false;
}

// =====================================
// MANAGEMENT DASHBOARD
// =====================================

async function showManagementPanel() {
    setHidden("loginArea", true);
    setHidden("adminArea", false);

    if (isAdmin()) {
        $("authStatus").textContent = "Main Admin Dashboard";

        $("adminStatus").textContent =
            "You have full control over all 16 rooms.";
    } else {
        $("authStatus").textContent =
            `Room ${managedRoom} Sub-Admin Dashboard`;

        $("adminStatus").textContent =
            `You can manage only ${getRoomDisplay(managedRoom)}.`;
    }

    if (isAdmin()) {
        await initializeRooms();
    }

    await loadRooms();
    await loadStudents();
}

// =====================================
// LOGIN
// =====================================

$("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = $("adminEmail").value.trim();
    const password = $("adminPassword").value;

    showMessage("loginMessage", "Logging in...");

    try {
        const credential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        const valid = await checkUserRole(credential.user);

        if (!valid) {
            await signOut(auth);

            showMessage(
                "loginMessage",
                "Access denied. You are not an authorized Admin or Sub-Admin."
            );

            return;
        }

        showMessage("loginMessage", "Login successful.", true);

        await showManagementPanel();

    } catch (error) {
        console.error(error);

        showMessage(
            "loginMessage",
            getFriendlyError(error)
        );
    }
});

// =====================================
// FORGOT PASSWORD
// =====================================

$("forgotPasswordButton").addEventListener("click", async () => {
    const email = $("adminEmail").value.trim();

    if (!email) {
        showMessage(
            "loginMessage",
            "Please enter your registered email address first."
        );

        $("adminEmail").focus();
        return;
    }

    try {
        await sendPasswordResetEmail(auth, email);

        showMessage(
            "loginMessage",
            "Password reset email sent. Please check your inbox.",
            true
        );

    } catch (error) {
        console.error(error);

        showMessage(
            "loginMessage",
            getFriendlyError(error)
        );
    }
});

// =====================================
// FRIENDLY FIREBASE ERRORS
// =====================================

function getFriendlyError(error) {
    const code = error?.code || "";

    const messages = {
        "auth/invalid-email": "Invalid email address.",
        "auth/user-not-found": "No account found with this email.",
        "auth/wrong-password": "Incorrect password.",
        "auth/invalid-credential": "Incorrect email or password.",
        "auth/too-many-requests": "Too many attempts. Please try later.",
        "auth/network-request-failed": "Network error. Check your internet.",
        "auth/missing-email": "Please enter your email address.",
        "auth/invalid-password": "Invalid password.",
        "permission-denied": "Permission denied. Check Firestore Rules.",
        "unavailable": "Service unavailable. Please try again."
    };

    return messages[code] ||
        error?.message ||
        "Something went wrong. Please try again.";
}

// =====================================
// LOGOUT
// =====================================

$("logoutButton").addEventListener("click", async () => {
    try {
        await signOut(auth);
    } catch (error) {
        console.error(error);
        alert(getFriendlyError(error));
    }
});

// =====================================
// AUTH STATE
// =====================================

onAuthStateChanged(auth, async (user) => {
    currentUser = user;

    if (!user) {
        currentRole = null;
        managedRoom = null;

        setHidden("loginArea", false);
        setHidden("adminArea", true);

        // IMPORTANT:
        // Load public directory even without login.
        await loadPublicDirectory();

        return;
    }

    try {
        const valid = await checkUserRole(user);

        if (!valid) {
            await signOut(auth);
            showMessage(
                "loginMessage",
                "This account has no management permission."
            );
            return;
        }

        await showManagementPanel();

    } catch (error) {
        console.error(error);

        showMessage(
            "loginMessage",
            getFriendlyError(error)
        );
    }
});

// =====================================
// LOAD SELECTED ROOM DETAILS
// =====================================

$("managedRoomSelect").addEventListener("change", () => {
    loadSelectedRoomDetails();
});

function loadSelectedRoomDetails() {
    const room = isSubAdmin()
        ? managedRoom
        : normalizeRoom($("managedRoomSelect").value);

    if (!room) return;

    $("customRoomName").value = roomNames[room] || "";
    $("roomDescription").value = roomDescriptions[room] || "";
}

// =====================================
// SAVE ROOM DETAILS
// =====================================

$("roomNameForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || !currentRole) return;

    const room = isSubAdmin()
        ? managedRoom
        : normalizeRoom($("managedRoomSelect").value);

    if (!canManageRoom(room)) {
        showMessage("roomMessage", "You cannot manage this room.");
        return;
    }

    const name = $("customRoomName").value.trim();
    const description = $("roomDescription").value.trim();

    if (!name) {
        showMessage("roomMessage", "Please enter a room name.");
        return;
    }

    try {
        await updateDoc(doc(db, "rooms", room), {
            name,
            description,
            updatedAt: serverTimestamp()
        });

        showMessage(
            "roomMessage",
            "Room details updated successfully.",
            true
        );

        await loadRooms();

    } catch (error) {
        console.error(error);

        showMessage(
            "roomMessage",
            getFriendlyError(error)
        );
    }
});

// =====================================
// ADD STUDENT
// =====================================

$("studentForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || !currentRole) return;

    const name = $("studentName").value.trim();
    const studentId = $("studentId").value.trim();
    const department = $("studentDepartment").value.trim();

    const room = isSubAdmin()
        ? managedRoom
        : normalizeRoom($("studentRoom").value);

    const phone = $("studentPhone").value.trim();
    const whatsapp = $("studentWhatsapp").value.trim();
    const facebook = $("studentFacebook").value.trim();

    if (!canManageRoom(room)) {
        showMessage("studentFormMessage", "You cannot manage this room.");
        return;
    }

    if (!name || !studentId || !department) {
        showMessage(
            "studentFormMessage",
            "Please fill in all required fields."
        );
        return;
    }

    try {
        const roomStudents = students.filter(
            (student) => normalizeRoom(student.room) === room
        );

        if (roomStudents.length >= MAX_STUDENTS_PER_ROOM) {
            showMessage(
                "studentFormMessage",
                `Room ${room} is full. Maximum four students are allowed.`
            );
            return;
        }

        let availableSlot = null;

        for (let slot = 1; slot <= MAX_STUDENTS_PER_ROOM; slot++) {
            const slotId = `${room}_${slot}`;

            const alreadyUsed = students.some(
                (student) => student.id === slotId
            );

            if (!alreadyUsed) {
                availableSlot = slot;
                break;
            }
        }

        if (availableSlot === null) {
            showMessage(
                "studentFormMessage",
                "No available student slot in this room."
            );
            return;
        }

        const studentDocumentId = `${room}_${availableSlot}`;

        await setDoc(doc(db, "students", studentDocumentId), {
            name,
            studentId,
            department,
            room,
            slot: availableSlot,
            phone,
            whatsapp,
            facebook,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });

        showMessage(
            "studentFormMessage",
            "Student added successfully.",
            true
        );

        $("studentForm").reset();

        if (isSubAdmin()) {
            $("studentRoom").value = managedRoom;
        }

        await loadStudents();

    } catch (error) {
        console.error(error);

        showMessage(
            "studentFormMessage",
            getFriendlyError(error)
        );
    }
});

// =====================================
// MANAGE STUDENTS
// =====================================

function renderManagerStudents() {
    const container = $("managerStudentList");

    if (!container) return;

    const manageableStudents = students.filter((student) => {
        return canManageRoom(student.room);
    });

    if (!manageableStudents.length) {
        container.innerHTML = `
            <p class="account-note">
                No students found in your permitted room.
            </p>
        `;
        return;
    }

    container.innerHTML = manageableStudents.map((student) => `
        <div class="student-card">

            <h4>${escapeHTML(student.name || "Unknown")}</h4>

            <p>
                <strong>ID:</strong>
                ${escapeHTML(student.studentId || "N/A")}
            </p>

            <p>
                <strong>Department:</strong>
                ${escapeHTML(student.department || "N/A")}
            </p>

            <p>
                <strong>Room:</strong>
                ${escapeHTML(student.room || "N/A")}
            </p>

            <div class="student-actions">

                <button
                    type="button"
                    class="secondary-btn"
                    data-edit="${escapeHTML(student.id)}">
                    <i class="fa-solid fa-pen"></i>
                    Edit
                </button>

                <button
                    type="button"
                    class="danger-btn"
                    data-delete="${escapeHTML(student.id)}">
                    <i class="fa-solid fa-trash"></i>
                    Delete
                </button>

            </div>

        </div>
    `).join("");
}

// =====================================
// EDIT STUDENT
// =====================================

$("managerStudentList").addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
        await editStudent(editButton.dataset.edit);
    }

    if (deleteButton) {
        await removeStudent(deleteButton.dataset.delete);
    }
});

async function editStudent(studentDocumentId) {
    const student = students.find(
        (item) => item.id === studentDocumentId
    );

    if (!student || !canManageRoom(student.room)) {
        alert("You cannot edit this student.");
        return;
    }

    const name = prompt("Student Name:", student.name || "");
    if (name === null) return;

    const studentId = prompt("Student ID:", student.studentId || "");
    if (studentId === null) return;

    const department = prompt(
        "Department:",
        student.department || ""
    );
    if (department === null) return;

    const phone = prompt("Phone Number:", student.phone || "");
    if (phone === null) return;

    const whatsapp = prompt(
        "WhatsApp Number:",
        student.whatsapp || ""
    );
    if (whatsapp === null) return;

    const facebook = prompt(
        "Facebook Link:",
        student.facebook || ""
    );
    if (facebook === null) return;

    if (!name.trim() || !studentId.trim() || !department.trim()) {
        alert("Name, Student ID and Department are required.");
        return;
    }

    try {
        await updateDoc(
            doc(db, "students", studentDocumentId),
            {
                name: name.trim(),
                studentId: studentId.trim(),
                department: department.trim(),
                phone: phone.trim(),
                whatsapp: whatsapp.trim(),
                facebook: facebook.trim(),
                updatedAt: serverTimestamp()
            }
        );

        alert("Student information updated successfully.");

        await loadStudents();

    } catch (error) {
        console.error(error);
        alert(getFriendlyError(error));
    }
}

// =====================================
// DELETE STUDENT
// =====================================

async function removeStudent(studentDocumentId) {
    const student = students.find(
        (item) => item.id === studentDocumentId
    );

    if (!student || !canManageRoom(student.room)) {
        alert("You cannot delete this student.");
        return;
    }

    const confirmDelete = confirm(
        `Are you sure you want to delete ${student.name}?`
    );

    if (!confirmDelete) return;

    try {
        await deleteDoc(doc(db, "students", studentDocumentId));

        alert("Student deleted successfully.");

        await loadStudents();

    } catch (error) {
        console.error(error);
        alert(getFriendlyError(error));
    }
}

// =====================================
// SEARCH
// =====================================

$("searchInput").addEventListener("input", () => {
    if ($("studentHeading")) {
        $("studentHeading").textContent = "Student Directory";
    }

    renderPublicStudents();
});

console.log("7th Floor Student Directory initialized.");
