const simulationReasons={
 'invalid-cycle':'Некоректний 5.145',
 'unknown-enable':'Невідомий 5.144',
 'missing-active-slot':'Активний слот не зчитано',
 'unsupported-function':'Непідтримувана функція',
 'unknown-function':'Невідомий код функції',
 'missing-operand':'Відсутній операнд',
 'unknown-pch':'Невідома адреса PCH',
 'unknown-signal':'Невідомий сигнал',
 'partial-signal':'Частково визначений сигнал',
 'unknown-output':'Невідомий вихід',
 'partial-output':'Частково визначений вихід',
 'copy-hold-time':'Модель F0 доступна для T = 10 мс',
 'reversed-limits':'Межі задано у зворотному порядку',
 'zero-divisor':'Нульовий дільник',
 'threshold-equality':'Поведінку на рівності не підтверджено',
 'negative-tolerance':'Від’ємний допуск',
 'unsupported-scaling-domain':'Вхід поза підтриманою областю масштабування',
 'initial-clock':'Початковий CLK невідомий',
 'initial-output':'Початковий OUT невідомий',
 'numeric-high-level':'Числове значення H невідоме',
 'arithmetic-width-or-rounding':'Не підтверджено розрядність або округлення'
};

const simulationTranslations=`
Перейти до симуляції|Switch to simulation|Przejdź do symulacji
Повернутися до редагування|Return to editing|Wróć do edycji
Запуск|Run|Uruchom
Пауза|Pause|Pauza
Продовжити|Resume|Wznów
Зупинка|Stop|Zatrzymaj
Скидання|Reset|Resetuj
Один цикл|Single scan|Jeden cykl
Швидкість|Speed|Prędkość
Віртуальний час, мс|Virtual time, ms|Czas wirtualny, ms
Тривалість циклу, мс|Scan period, ms|Czas cyklu, ms
Виконано циклів|Scans completed|Wykonane cykle
Політика циклу й початковий стан потребують стендової перевірки.|Scan order and initial state require bench verification.|Kolejność wykonania i stan początkowy wymagają weryfikacji stanowiskowej.
5.144 = OFF. Входи зчитуються, виконання слотів вимкнено.|5.144 = OFF. Inputs are sampled, slot execution is disabled.|5.144 = OFF. Wejścia są próbkowane, wykonywanie bloków jest wyłączone.
Віртуальні входи|Virtual inputs|Wejścia wirtualne
Внутрішній сигнал ПЧ|Internal drive signal|Sygnał wewnętrzny przemiennika
Перемкнути DI|Toggle DI|Przełącz DI
Повзунок|Slider|Suwak
Задати|Set|Ustaw
Імпульс|Pulse|Impuls
Задати невідоме значення|Set unknown value|Ustaw wartość nieznaną
Спостерігати за сигналом|Watch signal|Obserwuj sygnał
Додати сигнал|Add signal|Dodaj sygnał
Спостережуваний PCH|Watched PCH|Obserwowany PCH
Сигнал|Signal|Sygnał
Сире значення|Raw value|Wartość surowa
Фізична величина|Scaled value|Wartość przeskalowana
Прибрати сигнал зі спостереження|Remove watched signal|Usuń obserwowany sygnał
Часові діаграми|Time charts|Wykresy czasowe
Виберіть до 12 сигналів для запису останніх 512 циклів.|Select up to 12 signals to record the last 512 scans.|Wybierz maksymalnie 12 sygnałów do zapisu ostatnich 512 cykli.
Експорт історії CSV|Export history CSV|Eksportuj historię CSV
Діагностика симуляції|Simulation diagnostics|Diagnostyka symulacji
Виконується|Running|Wykonywanie
Зупинено|Stopped|Zatrzymano
Без стану|Stateless|Bez pamięci
Очікує на стендову перевірку|Requires bench verification|Wymaga weryfikacji stanowiskowej
Обмежена модель|Bounded model|Model ograniczony
Документована функція|Documented function|Funkcja udokumentowana
Некоректний 5.145|Invalid 5.145|Nieprawidłowy 5.145
Невідомий 5.144|Unknown 5.144|Nieznany 5.144
Активний слот не зчитано|Active slot missing|Brak aktywnego bloku
Непідтримувана функція|Unsupported function|Funkcja nieobsługiwana
Невідомий код функції|Unknown function code|Nieznany kod funkcji
Відсутній операнд|Missing operand|Brak argumentu
Невідома адреса PCH|Unknown PCH address|Nieznany adres PCH
Невідомий сигнал|Unknown signal|Sygnał nieznany
Частково визначений сигнал|Partially known signal|Sygnał częściowo znany
Невідомий вихід|Unknown output|Wyjście nieznane
Частково визначений вихід|Partially known output|Wyjście częściowo znane
Модель F0 доступна для T = 10 мс|F0 model applies at T = 10 ms|Model F0 jest dostępny dla T = 10 ms
Межі задано у зворотному порядку|Limits in reverse order|Granice podano w odwrotnej kolejności
Нульовий дільник|Zero divisor|Dzielnik równy zero
Поведінку на рівності не підтверджено|Equality behavior unverified|Brak potwierdzenia zachowania dla równości
Від’ємний допуск|Negative tolerance|Ujemna tolerancja
Вхід поза підтриманою областю масштабування|Input outside supported scaling domain|Wejście poza obsługiwanym zakresem skalowania
Початковий CLK невідомий|Initial CLK unknown|Nieznany początkowy CLK
Початковий OUT невідомий|Initial OUT unknown|Nieznany początkowy OUT
Числове значення H невідоме|Numeric H value unknown|Nieznana wartość liczbowa H
Не підтверджено розрядність або округлення|Arithmetic width or rounding unverified|Niezweryfikowana szerokość słowa lub zaokrąglanie
Введіть ціле число.|Enter an integer.|Wpisz liczbę całkowitą.
Діапазон AI від 0 до 1000.|AI range is 0 to 1000.|Zakres AI od 0 do 1000.
`;
for(const row of simulationTranslations.trim().split('\n')){
 const [uk,en,pl]=row.split('|');
 UI_TRANSLATIONS.en[uk]=en;
 UI_TRANSLATIONS.pl[uk]=pl;
}
