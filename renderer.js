let data = {};

const dateInput = document.getElementById('date');
const titleInput = document.getElementById('title');
const list1 = document.getElementById('list1');
const list2 = document.getElementById('list2');

dateInput.value = new Date().toLocaleDateString('sv-SE');

function render_td () {
    list1.innerHTML = '';
    const day = data[dateInput.value || 'nodate'];
    if (!day) return;

    for (const text of day.todo){
        const li = document.createElement('li');
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        const span = document.createElement('span')
        
        checkbox.type = 'checkbox';
        checkbox.name = 'td';
        span.textContent = text;

        label.appendChild(checkbox);
        label.appendChild(span);
        li.appendChild(label);
        list1.appendChild(li);
    }
}

function render_done(){
    list2.innerHTML = '';
    const day = data[dateInput.value || 'nodate'];
    if(!day) return;
    for (const text of day.done){
        const li = document.createElement('li');
        li.textContent = text;
        list2.appendChild(li);
    }
}

function renderAll(){
    render_done();
    render_td();
}

async function addTodo () {
    const title = titleInput.value.trim();
    if (!title) return;
    const date = dateInput.value || 'nodate';
    data[date] ??= { todo: [], done: [] };
    data[date].todo.push(title);

    await window.api.saveData(data);
    titleInput.value = '';
    renderAll();
}

async function done() {
    const date = dateInput.value || 'nodate';
    const day = data[date];
    if (!day) return;

    const checks = document.querySelectorAll('input[name="td"]');
    const remaining = [];

    checks.forEach((cb,i) => {
        if (cb.checked) day.done.push(day.todo[i]);
        else remaining.push(day.todo[i]);
    }); 

    day.todo = remaining;
    
    await window.api.saveData(data);
    renderAll();
}

document.getElementById('done').addEventListener('click', done);
document.getElementById('add').addEventListener('click', addTodo);
titleInput.addEventListener('keydown', (e) => {if (e.key === 'Enter') addTodo(); });
dateInput.addEventListener('change', renderAll);


(async () => {
    data = await window.api.loadData();
    renderAll();
})();
