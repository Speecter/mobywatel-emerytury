# -*- coding: utf-8 -*-
"""Asystent mEmerytura: obsługa API zgodnego z OpenAI oraz tryb lokalny
z dynamiczną kalkulacją pierwszej emerytury (Kobieta 60 lat / Mężczyzna 65 lat)
oraz wiedzą o organach i klasach uprzywilejowanych w Polsce (2026)."""
import json, os, re, urllib.request, urllib.error
from persony import (
    PERSONY,
    EMERYTURA_MINIMALNA_2026_BRUTTO,
    EMERYTURA_MINIMALNA_2026_NETTO,
    oblicz_emeryture,
)

PROVIDER = os.environ.get("PROVIDER", "demo").lower()
OPENAI_BASE_URL = (os.environ.get("OPENAI_BASE_URL") or "http://127.0.0.1:11434/v1").rstrip("/")
MODEL = os.environ.get("MODEL", "")
MODEL_API_KEY = os.environ.get("MODEL_API_KEY", "")
TIMEOUT = int(os.environ.get("MODEL_TIMEOUT") or 60)


def fmt_zl(v):
    return ("{:,.2f}".format(float(v))).replace(",", " ").replace(".", ",") + " zł"


def system_prompt(persona, produkty_dodane):
    p = persona
    dodane_txt = ", ".join(f"{x['typ']} ({x['firma']}: {fmt_zl(x['saldo'])})" for x in produkty_dodane) or "brak dodatkowych"
    kalk_txt = ""
    if p["typ"] == "pracujacy":
        k = oblicz_emeryture(p, "K", filar3=produkty_dodane)
        m = oblicz_emeryture(p, "M", filar3=produkty_dodane)
        kalk_txt = (
            f" Estymacja pierwszej emerytury dla wieku {p['wiek']} lat: "
            f"Kobieta (60 lat, rok {k['rok_przejscia']}): {fmt_zl(k['netto'])} netto ({fmt_zl(k['brutto'])} brutto); "
            f"Mężczyzna (65 lat, rok {m['rok_przejscia']}): {fmt_zl(m['netto'])} netto ({fmt_zl(m['brutto'])} brutto)."
        )
    return (
        f"Jesteś asystentem mEmerytura w aplikacji mObywatel. "
        f"Rozmawiasz z: {p['imie']} {p['nazwisko']}, wiek {p['wiek']} lat, płeć {p['plec']}, organ: {p['organ']}, staż: {p.get('staz_etykieta')}.{kalk_txt} "
        f"Dodane produkty poza I filarem: {dodane_txt}. "
        f"Organy I filaru w Polsce (2026): "
        f"1) ZUS (powszechny 60 K / 65 M; minimalna {fmt_zl(EMERYTURA_MINIMALNA_2026_BRUTTO)} brutto przy 20 K / 25 M latach stażu; "
        f"uprzywilejowani w ZUS: górnicy po 25 latach pod ziemią, pomostowe 55 K / 60 M, nauczyciele — świadczenie kompensacyjne, twórcy i artyści, Mama 4+). "
        f"2) Organy poza ZUS: ZER MSWiA (Policja, PSP, SG, SOP, ABW, AW, CBA, KAS, Straż Marszałkowska, świadczenie ratownicze OSP), "
        f"WBE MON (żołnierze zawodowi, SKW, SWW), BESW (Służba Więzienna), KRUS (rolnicy), Sądy i Prokuratury (stan spoczynku). "
        f"Odpowiadaj po polsku, neutralnie, konkretnie i krótko (2–4 zdania)."
    )


def odpowiedz_llm(messages, persona, produkty_dodane):
    body = {
        "model": MODEL,
        "messages": [{"role": "system", "content": system_prompt(persona, produkty_dodane)}] + messages,
        "max_tokens": 500,
        "temperature": 0.3
    }
    headers = {"Content-Type": "application/json"}
    if MODEL_API_KEY:
        headers["Authorization"] = "Bearer " + MODEL_API_KEY
    req = urllib.request.Request(OPENAI_BASE_URL + "/chat/completions", data=json.dumps(body).encode("utf-8"), headers=headers)
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        out = json.loads(r.read().decode("utf-8"))
    txt = (((out.get("choices") or [{}])[0] or {}).get("message") or {}).get("content") or ""
    txt = re.sub(r"(?s)<think>.*?</think>\s*", "", txt).strip()
    return txt or "Nie otrzymałem odpowiedzi. Spróbuj zadać pytanie inaczej."


def odpowiedz_demo(user_text, persona, produkty_dodane, alert_aktywny):
    q = (user_text or "").lower()
    p = persona
    typ = p["typ"]

    if any(k in q for k in ("krus", "rolnik", "rolnic")):
        return (
            "Rolnicy, ich małżonkowie i domownicy podlegają pod **KRUS** (Kasa Rolniczego Ubezpieczenia Społecznego), odrębny od ZUS fundusz emerytalno-rentowy dotowany z budżetu państwa.",
            ["Jakie organy działają poza ZUS?", "Kto ma emeryturę pomostową?"]
        )

    if any(k in q for k in ("sędz", "sedz", "prokurat", "spoczynk")):
        return (
            "Sędziowie i prokuratorzy przechodzą w tzw. **stan spoczynku** (poza ZUS), zachowując uposażenie wynoszące standardowo **75%** ostatniego wynagrodzenia zasadniczego i dodatku za wysługę lat.",
            ["Jakie służby obsługuje ZER MSWiA?", "Jak działa WBE (MON)?"]
        )

    if any(k in q for k in ("wojsk", "żołnierz", "zolnierz", "wbe", "mon", "więzien", "wiezien", "besw", "policj", "zer", "mswia", "mundur", "straż", "straz")):
        return (
            "Służby mundurowe korzystają z zaopatrzenia emerytalnego z budżetu państwa poza ZUS: **ZER MSWiA** obsługuje Policję, PSP, SG, SOP, ABW, AW, CBA, Służbę Celno-Skarbową i Straż Marszałkowską; **WBE (MON)** — żołnierzy zawodowych, SKW i SWW; **BESW** — Służbę Więzienną.",
            ["Jakie grupy są uprzywilejowane w ZUS?", "Jak działa KRUS i stan spoczynku?"]
        )

    if any(k in q for k in ("górni", "gorni", "kopalni", "pod ziemi")):
        return (
            "Emerytury górnicze obsługują wyspecjalizowane wydziały **ZUS**. Praca górnicza pod ziemią daje prawo do emerytury **bez względu na wiek** po **25 latach** takiej pracy (lub w wieku 50/55 lat przy odpowiednim stażu) oraz korzystne przeliczniki.",
            ["Kto ma emeryturę pomostową?", "Jak działają świadczenia nauczycieli?"]
        )

    if any(k in q for k in ("pomostow", "nauczyc", "kompensac", "mama 4", "twórc", "tworc", "artyst", "uprzywilej", "wcześniejsz", "wczesniejsz", "organy", "poza zus")):
        return (
            "W ramach **ZUS** wcześniejsze ścieżki mają: **górnicy** (25 lat pod ziemią), zawody z **emeryturą pomostową** (55 K / 60 M), **nauczyciele** (świadczenie kompensacyjne po 30 latach, w tym 20 przy tablicy), twórcy i program **Mama 4+**. Poza ZUS działają **ZER MSWiA**, **WBE (MON)**, **BESW**, **KRUS** oraz **stan spoczynku** sędziów i prokuratorów.",
            ["Porównaj kalkulację 60 i 65 lat", "Jak działają filary II i III?"]
        )

    if any(k in q for k in ("kobiet", "mężczyzn", "mezczyzn", "porówn", "porown", "60", "65", "kalkul", "estym", "szacow", "wiek", "kiedy", "ile")):
        if typ == "pracujacy":
            k = oblicz_emeryture(p, "K", filar3=produkty_dodane)
            m = oblicz_emeryture(p, "M", filar3=produkty_dodane)
            uwaga = f" Dodatkowo uwzględniono uprawnienie szczególne: **{p['uprzywilejowana_uwaga']}**." if p.get("uprzywilejowana_uwaga") else ""
            return (
                f"Dla Twojego obecnego wieku (**{p['wiek']} lat**) szacowana pierwsza emerytura wynosi:\n"
                f"• **Kobieta (60 lat, rok {k['rok_przejscia']})**: **{fmt_zl(k['netto'])} netto** ({fmt_zl(k['brutto'])} brutto)\n"
                f"• **Mężczyzna (65 lat, rok {m['rok_przejscia']})**: **{fmt_zl(m['netto'])} netto** ({fmt_zl(m['brutto'])} brutto).{uwaga}",
                ["Kto ma wcześniejszą emeryturę?", "Jak działają filary II i III?", "Zasady emerytury minimalnej"]
            )
        if typ == "emeryt":
            return (
                f"Powszechny wiek emerytalny w Polsce to **60 lat dla kobiet** i **65 lat dla mężczyzn**. Osiągnęłaś już wiek emerytalny i pobierasz świadczenie z ZUS.",
                ["Kiedy kolejna wypłata?", "Jakie są filary II i III?"]
            )
        return (
            f"Masz obecnie **{p['wiek']} lat** i nie odnotowano jeszcze składek w ZUS. Powszechny wiek emerytalny to **60 lat (kobiety)** oraz **65 lat (mężczyźni)**.",
            ["Kto ma wcześniejszą emeryturę?", "Czym jest emerytura minimalna?"]
        )

    if any(k in q for k in ("wypłat", "wyplat", "alert", "powiadom")):
        if typ == "emeryt":
            e = p["emerytura_biezaca"]
            stan_a = "Alert o przelewie jest już włączony." if alert_aktywny else "Możesz jednym kliknięciem włączyć alert na głównym kafelku."
            return (
                f"Twoja aktualna emerytura wynosi **{fmt_zl(e['kwota_netto'])} netto** ({fmt_zl(e['kwota_brutto'])} brutto). Najbliższa wypłata z ZUS wpłynie **{e['nastepna_wyplata']}**. {stan_a}",
                ["Jak dodać produkt z III filaru?", "Zasady emerytury minimalnej"]
            )
        return (
            "Alerty terminu wypłaty emerytury są dostępne dla osób pobierających świadczenie.",
            ["Porównaj kalkulację 60 i 65 lat", "Jak działają filary II i III?"]
        )

    if any(k in q for k in ("filar", "ike", "ikze", "oipe", "ppk", "ppe", "ofe", "produkt", "dodać", "dodac")):
        if not produkty_dodane:
            return (
                "Obecnie w mEmeryturze widoczny jest wyłącznie I filar. Możesz dodać produkty z **II filaru (OFE)** oraz **III filaru (IKE, IKZE, OIPE, PPK, PPE)** przyciskiem **Dodaj produkt**, aby mieć pełny podgląd oszczędności.",
                ["Porównaj kalkulację 60 i 65 lat", "Czym jest OIPE?"]
            )
        suma_f3 = sum(x["saldo"] for x in produkty_dodane)
        return (
            f"W mEmeryturze możesz połączyć **Filar II (OFE)** oraz **Filar III (IKE, IKZE, OIPE, PPK, PPE)** przyciskiem **Dodaj produkt**. Aktualnie w III filarze masz **{len(produkty_dodane)}** produkty o łącznym saldzie **{fmt_zl(suma_f3)}**.",
            ["Porównaj kalkulację 60 i 65 lat", "Czym jest OIPE?"]
        )

    if any(k in q for k in ("minimaln", "najniższ", "najnizsz", "2026")):
        return (
            f"Od 1 marca 2026 r. emerytura minimalna wynosi **{fmt_zl(EMERYTURA_MINIMALNA_2026_BRUTTO)} brutto** (ok. **{fmt_zl(EMERYTURA_MINIMALNA_2026_NETTO)} netto**). Wymaga wieku emerytalnego (60 K / 65 M) oraz stażu **20 lat (kobiety)** lub **25 lat (mężczyźni)**.",
            ["Kto ma wcześniejszą emeryturę?", "Jak działają filary II i III?"]
        )

    if typ == "pracujacy":
        w = oblicz_emeryture(p, filar3=produkty_dodane)
        return (
            f"Cześć {p['imie']}. Przy obecnym wieku **{p['wiek']} lat** Twoja szacowana pierwsza emerytura ({p['organ']}, wiek przejścia: {w['wiek_docelowy']} lat) to **{fmt_zl(w['netto'])} netto** ({fmt_zl(w['brutto'])} brutto). W czym mogę pomóc?",
            ["Sprawdź mój wiek emerytalny", "Kto ma wcześniejszą emeryturę?", "Jak działają filary II i III?"]
        )
    if typ == "emeryt":
        e = p["emerytura_biezaca"]
        return (
            f"Dzień dobry {p['imie']}. Twoja aktualna emerytura to **{fmt_zl(e['kwota_netto'])} netto**, a najbliższy przelew z ZUS zaplanowano na **{e['nastepna_wyplata']}**.",
            ["Kiedy kolejna wypłata?", "Jak dodać produkt z III filaru?"]
        )
    return (
        f"Cześć {p['imie']}. Nie odnotowano jeszcze składek na Twoim koncie ZUS. Mogę wyjaśnić zasady wieku emerytalnego, organy poza ZUS oraz dodatkowe filary.",
        ["Jaki jest wiek emerytalny w Polsce?", "Kto ma wcześniejszą emeryturę?"]
    )


def run(messages, persona_id, produkty_dodane=None, alert_aktywny=False):
    persona = PERSONY.get(persona_id) or PERSONY["marta"]
    produkty = produkty_dodane if produkty_dodane is not None else persona.get("filar3", [])
    user_text = ""
    for m in reversed(messages or []):
        if m.get("role") == "user":
            user_text = m.get("content", "")
            break

    if PROVIDER == "zgodny" and MODEL:
        try:
            reply = odpowiedz_llm(messages, persona, produkty)
            return {"reply": reply, "provider": "llm", "chips": []}
        except Exception:
            reply, chips = odpowiedz_demo(user_text, persona, produkty, alert_aktywny)
            return {"reply": reply, "provider": "local", "chips": chips}

    reply, chips = odpowiedz_demo(user_text, persona, produkty, alert_aktywny)
    return {"reply": reply, "provider": "local", "chips": chips}
