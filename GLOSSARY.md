# w2_api

Reads car ads from third-party sales sites and works out what it would cost to order the car. People use it through a Telegram bot.

## Language

**Ad**:
A car offered for sale on a third-party site, as this system has recorded it from its address.
_Avoid_: Listing
_In Russian_: объявление

**Ad page**:
The page a site serves at an **Ad**'s address, before anything has been read from it.
_In Russian_: страница объявления

**Challenge**:
An interim page a site serves in place of an **Ad page** to check the visitor. It may give way to the **Ad page** on its own.
_In Russian_: проверка

**Block**:
A site's refusal to serve an **Ad page**. A **Challenge** that does not give way counts as a **Block**.
_In Russian_: блокировка

**Unsupported page**:
A page that was served at the given address but carries no car data this system can read. It is neither a **Challenge** nor a **Block**.
_In Russian_: неподдерживаемая страница
