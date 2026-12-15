// A small, invented film graph for the explorer's end-to-end test, plus one
// supernode with 450 neighbors to exercise the expand limit.
CREATE CONSTRAINT person_name IF NOT EXISTS FOR (p:Person) REQUIRE p.name IS UNIQUE;
CREATE CONSTRAINT film_title IF NOT EXISTS FOR (f:Film) REQUIRE f.title IS UNIQUE;
UNWIND [
  {name: 'Ada Lindqvist', born: 1971}, {name: 'Ben Okafor', born: 1980}, {name: 'Cleo Marchetti', born: 1985},
  {name: 'Dev Raman', born: 1968}, {name: 'Eli Brandt', born: 1990}, {name: 'Fay Moreau', born: 1977},
  {name: 'Gus Halloran', born: 1962}, {name: 'Hana Sato', born: 1993}
] AS p CREATE (:Person {name: p.name, born: p.born});
UNWIND [
  {title: 'Northern Lights', released: 2001, premiered: date('2001-03-09')},
  {title: 'Paper Moon Harbor', released: 2005, premiered: date('2005-10-21')},
  {title: 'Glass Orchard', released: 2010, premiered: date('2010-06-04')},
  {title: 'Signal Fire', released: 2015, premiered: date('2015-11-13')},
  {title: 'Quiet Machines', released: 2020, premiered: date('2020-02-28')}
] AS f CREATE (:Film {title: f.title, released: f.released, premiered: f.premiered, location: point({latitude: 59.3, longitude: 18.0})});
UNWIND [
  ['Ada Lindqvist', 'Northern Lights', 'Ingrid'], ['Ben Okafor', 'Northern Lights', 'Tomas'],
  ['Ben Okafor', 'Paper Moon Harbor', 'Captain'], ['Hana Sato', 'Paper Moon Harbor', 'Mika'],
  ['Cleo Marchetti', 'Glass Orchard', 'Lucia'], ['Eli Brandt', 'Glass Orchard', 'Jonas'],
  ['Eli Brandt', 'Signal Fire', 'Operator'], ['Fay Moreau', 'Signal Fire', 'Anne'],
  ['Fay Moreau', 'Quiet Machines', 'Engineer'], ['Cleo Marchetti', 'Quiet Machines', 'Voice']
] AS a
MATCH (p:Person {name: a[0]}), (f:Film {title: a[1]}) CREATE (p)-[:ACTED_IN {roles: [a[2]]}]->(f);
UNWIND [['Dev Raman', 'Northern Lights'], ['Dev Raman', 'Glass Orchard'], ['Gus Halloran', 'Paper Moon Harbor'],
        ['Gus Halloran', 'Signal Fire'], ['Gus Halloran', 'Quiet Machines']] AS d
MATCH (p:Person {name: d[0]}), (f:Film {title: d[1]}) CREATE (p)-[:DIRECTED]->(f);
MATCH (a:Person {name: 'Ada Lindqvist'}), (b:Person {name: 'Dev Raman'}) CREATE (a)-[:FOLLOWS {since: 2019}]->(b);
MATCH (h:Person {name: 'Hana Sato'}), (e:Person {name: 'Eli Brandt'}) CREATE (h)-[:FOLLOWS {since: 2021}]->(e);
CREATE (h:Station {name: 'Central Station'}) WITH h
UNWIND range(1, 450) AS i CREATE (h)-[:LINKS {weight: i % 7}]->(:Stop {name: 'Stop ' + i, idx: i});
